# Hnefatafl — Provozní příručka, rozchození na serveru a dokumentace kódu

Tento dokument popisuje kompletní zapojení, zprovoznění od nuly, bezvýpadkové nasazování (Blue/Green) a architekturu kódu aplikace **Hnefatafl**. Je navržený tak, aby byl okamžitě použitelný pro člověka i pro nové LLM, které se do projektu teprve zapojuje.

---

## 1. Architektura a datové toky

Veřejný provoz už nejde přímo na kontejner s Flask/Socket.IO aplikací. Na hostu běží **Cloudflare Tunnel (`cloudflared`)**, jehož konfigurace zůstává trvale připnutá na lokální Nginx reverse proxy (`127.0.0.1:5050`). Ta přepíná provoz mezi dvěma aplikačními sloty (`blue` na `5051` a `green` na `5052`).

```text
Internet / Prohlížeč (https://hnefatafl.valhalla-server.org)
  │
  ▼
Cloudflare Tunnel (cloudflared na hostu; nemění se při deployi)
  │
  ▼
127.0.0.1:5050  [hnefatafl-proxy — nginx:alpine, network_mode: host]
  ├── aktivní slot:  127.0.0.1:5051 -> hnefatafl-blue  (kontejner :5000)
  └── záložní slot:  127.0.0.1:5052 -> hnefatafl-green (kontejner :5000)
                                              │
                                              ▼
                          Docker volume: hnefatafl_data -> /app/data (SQLite)
```

### Proč je to takto zapojené
* **Žádné úpravy Cloudflare Tunnelu při releasech:** Tunel má pořád stejný cíl `127.0.0.1:5050`.
* **Žádné shazování nových požadavků při buildu:** Nová verze se kompiluje (C++ engine + React/Vite frontend) a startuje v neaktivním slotu.
* **Sdílená perzistence:** Oba sloty sdílejí externí Docker volume `hnefatafl_data` připojené na `/app/data`.
* **Kompromis u aktivních her v RAM:** Přepnutí `nginx -s reload` chrání nové požadavky a načtení stránky; rozehrané místnosti držené pouze v paměti Python procesu se při `down` starého kontejneru ukončí, pokud není řešen reconnect a záloha stavu.

---

## 2. Rozchození na serveru od nuly

### 2.1 Předpoklady
* Linuxový server (`vk-server`) s nainstalovaným Dockerem + Docker Compose v2 pluginem (`docker compose`).
* Funkční `cloudflared` směrující `hnefatafl.valhalla-server.org` na `http://127.0.0.1:5050`.
* Přístup do Git repozitáře `https://github.com/DressedVojtech/Hnefatafl`.
* Respektování obsazených portů: port `8081` nepoužívat (drží ho `qbittorrent-nox`).

### 2.2 Klonování a sdílený Docker volume
```bash
mkdir -p ~/Hnefatafl
git clone https://github.com/DressedVojtech/Hnefatafl.git ~/Hnefatafl
cd ~/Hnefatafl

# Externí volume pro SQLite databázi (účty, ELO, historie her)
docker volume create hnefatafl_data
```

### 2.3 Migrace existující SQLite databáze (pokud už nějaká existuje)
Pokud před přechodem na Blue/Green existovala databáze na hostu nebo ve starém kontejneru:
```bash
docker inspect hnefatafl --format '{{json .Mounts}}' 2>/dev/null || true
ls -la ~/Hnefatafl/data 2>/dev/null || true

# Příklad kopie do volume hnefatafl_data přes pomocný kontejner:
docker run --rm \
  -v ~/Hnefatafl/data:/src:ro \
  -v hnefatafl_data:/dst \
  alpine sh -c 'cp -a /src/. /dst/ 2>/dev/null || true; ls -la /dst'
```

### 2.4 Konfigurační soubory (`proxy`, Compose, `deploy.sh`)

#### `proxy/nginx.conf`
```nginx
events {}
http {
  map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
  }

  upstream hnefatafl_active {
    server 127.0.0.1:5051;
  }

  server {
    listen 127.0.0.1:5050;

    location / {
      proxy_pass http://hnefatafl_active;
      proxy_http_version 1.1;
      proxy_set_header Host $host;
      proxy_set_header X-Real-IP $remote_addr;
      proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
      proxy_set_header X-Forwarded-Proto $scheme;
      proxy_set_header Upgrade $http_upgrade;
      proxy_set_header Connection $connection_upgrade;
      proxy_read_timeout 86400;
    }
  }
}
```

#### `docker-compose.proxy.yml`
```yaml
services:
  hnefatafl-proxy:
    image: nginx:alpine
    container_name: hnefatafl-proxy
    restart: unless-stopped
    network_mode: host
    volumes:
      - ./proxy/nginx.conf:/etc/nginx/nginx.conf:ro
```

#### `docker-compose.blue.yml`
```yaml
services:
  hnefatafl-blue:
    build: .
    container_name: hnefatafl-blue
    restart: unless-stopped
    stop_grace_period: 45s
    ports:
      - "127.0.0.1:5051:5000"
    volumes:
      - hnefatafl_data:/app/data
volumes:
  hnefatafl_data:
    external: true
```

#### `docker-compose.green.yml`
```yaml
services:
  hnefatafl-green:
    build: .
    container_name: hnefatafl-green
    restart: unless-stopped
    stop_grace_period: 45s
    ports:
      - "127.0.0.1:5052:5000"
    volumes:
      - hnefatafl_data:/app/data
volumes:
  hnefatafl_data:
    external: true
```

#### `deploy.sh`
```bash
#!/usr/bin/env bash
set -euo pipefail
cd ~/Hnefatafl

if grep -q "127.0.0.1:5051" proxy/nginx.conf; then
  TARGET="green"; PORT="5052"; COMPOSE="docker-compose.green.yml"; PROJ="hnefatafl-green"
  OLD_COMPOSE="docker-compose.blue.yml"; OLD_PROJ="hnefatafl-blue"
else
  TARGET="blue"; PORT="5051"; COMPOSE="docker-compose.blue.yml"; PROJ="hnefatafl-blue"
  OLD_COMPOSE="docker-compose.green.yml"; OLD_PROJ="hnefatafl-green"
fi

git pull
docker compose -f "$COMPOSE" -p "$PROJ" up -d --build

for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${PORT}/api/auth/me" || true)
  if [ "$code" = "200" ] || [ "$code" = "401" ]; then
    break
  fi
  sleep 1
done

sed -i "s/127.0.0.1:505[12]/127.0.0.1:${PORT}/g" proxy/nginx.conf
docker exec hnefatafl-proxy nginx -t
docker exec hnefatafl-proxy nginx -s reload

echo "Switched to $TARGET ($PORT). Old instance left running; stop later with:"
echo "  docker compose -f $OLD_COMPOSE -p $OLD_PROJ down"
```

### 2.5 První start a ověření
```bash
cd ~/Hnefatafl
chmod +x deploy.sh

# Postavit a otestovat blue slot
docker compose -f docker-compose.blue.yml -p hnefatafl-blue up -d --build
curl -sf http://127.0.0.1:5051/api/auth/me >/dev/null || true

# Uvolnit port 5050 pro proxy, nastartovat proxy i blue
docker compose -f docker-compose.blue.yml -p hnefatafl-blue down
docker compose -f docker-compose.proxy.yml -p hnefatafl-proxy up -d
docker compose -f docker-compose.blue.yml -p hnefatafl-blue up -d
```

---

## 3. Každodenní workflow (vývoj + nasazení)

1. **Vývoj na notebooku (`thinkpad-e16`, `~/dev/Hnefatafl`):**
   ```bash
   cd ~/dev/Hnefatafl
   git status -s
   git add -A
   git commit -m "Popis změny"
   git push origin main
   ```
2. **Nasazení na serveru (`vk-server`, `~/Hnefatafl`):**
   ```bash
   cd ~/Hnefatafl
   ./deploy.sh
   ```
3. **Úklid předchozího slotu (po ověření, že nová verze běží):**
   ```bash
   # Pokud je nově aktivní green (5052):
   docker compose -f docker-compose.blue.yml -p hnefatafl-blue down
   ```

---

## 4. Dokumentace kódu

### 4.1 Build a kontejnerizace
* **`Dockerfile`**: Multi-stage build:
  1. `cpp-builder` (`gcc:13`, `cmake`) — zkompiluje nativní engine `hnefatafl` z `CMakeLists.txt` a `engine/`.
  2. `web-builder` (`node:20-alpine`) — nainstaluje závislosti (`npm ci`) a sestaví React/Vite frontend do statických souborů.
  3. Finální stage (`python:3.12-slim`) — nainstaluje Flask / Flask-SocketIO balíky, zkopíruje `web/app.py`, binárku enginu a frontend build, vytvoří `/app/data`.
* **`docker-compose.blue.yml` / `docker-compose.green.yml`**: Identické definice služby s odlišným `container_name`, projektem a host portem (`5051` vs `5052`), `stop_grace_period: 45s` a sdíleným volume `hnefatafl_data:/app/data`.
* **`docker-compose.proxy.yml` + `proxy/nginx.conf`**: Reverse proxy na `127.0.0.1:5050` s podporou `Upgrade`/`Connection` hlaviček a dlouhým `proxy_read_timeout`.

### 4.2 Backend (`web/app.py`)
* **Konfigurace a session:**
  * `SECRET_KEY` se čte z `os.environ.get("SECRET_KEY", ...)` — v produkci je vhodné nastavit stabilní hodnotu v prostředí, aby se cookies nerozbily při rotaci kontejnerů.
  * `DB_PATH` se čte z `os.environ.get("DB_PATH", ...)` (výchozí `data/hnefatafl.db` / `/app/data`).
* **Flask-SocketIO:**
  * Běží v threading/WSGI režimu se `simple-websocket 1.1.0` (bez `eventlet`/`gevent`).
* **Databáze a historie her (`games`):**
  * Tabulka `games` uchovává metadata (`id`, `rules`, `time_sec`, `is_rated`, `created_at`), účastníky a ELO (`attackers_id`, `defenders_id`, `attackers_name`, `defenders_name`, `attackers_elo`, `defenders_elo`), výsledek (`result`, `reason`), tahy (`moves`, `pgn`) a rozšíření pro všechny režimy (`owner_id`, `mode`: `online`, `vs_bot`, `local`, `bot_vs_bot`).
  * `GET /api/games/history` vrací přehled partií daného uživatele (rated i casual).
  * `POST /api/games` umožňuje uložit dokončené lokální/bot partie přihlášeného uživatele.
  * `GET /api/games/<game_id>` vrací detail včetně `moves_list` a `pgn`.

### 4.3 Frontend (`web/frontend/src/`)
* **`hooks/useSocket.ts`**: Vytváří Socket.IO klienta s `transports: ["polling"]` a `upgrade: false`. Tím se obchází nestabilní WebSocket upgrade (`500` `ConnectionError`) přes proxy/tunel.
* **`api/authApi.ts`**: Zapouzdřuje volání auth API (`/api/auth/me`, přihlášení, odhlášení), vyhledávání hráčů a `saveGameRecord()` pro uložení ne-online partií.
* **`App.tsx`**:
  * Řídí hlavní navigaci, stav přihlášení (`user`), režimy hry a ukládání dokončených her přes `saveGameRecord` (s deduplikací přes `savedGameKeyRef`).
  * Zajišťuje responzivní detekci mobilu (`window.matchMedia("(max-width: 767px)")`) a otevírání/zavírání overlay sidebaru.
* **`components/AppSidebar.tsx`**:
  * Na desktopu pevný levý panel (`240px`); na mobilu výsuvný drawer (`position: fixed`, `transform: translateX(...)`) s tmavým backdropem a zavíráním po výběru položky.
  * Obsahuje vyhledávání hráčů a navigaci (`Play`, `Profile` s odznakem příchozích žádostí o přátelství, `Game History`).
* **`components/ProfilePage.tsx`**:
  * Zobrazuje profil přihlášeného i cizího hráče s bezpečným fallbackem `displayedUser?.username ?? targetUsername ?? ""` a null-safe přístupy k `user`.

---

## 5. Ověřování, logy a řešení problémů

```bash
# Kontejnery a porty
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
ss -tlnp | grep -E "5050|5051|5052|8081"

# Syntaxe Nginx a deploy skriptu
cd ~/Hnefatafl
docker exec hnefatafl-proxy nginx -t
grep -n -A3 "upstream hnefatafl_active" proxy/nginx.conf
bash -n deploy.sh

# Lokální smoke test (API + Socket.IO polling)
curl -i -s "http://127.0.0.1:5050/api/auth/me" | head -n 10
curl -s "http://127.0.0.1:5050/socket.io/?EIO=4&transport=polling" | head -c 120; echo

# Veřejný test přes Cloudflare Tunnel
curl -i -s "https://hnefatafl.valhalla-server.org/api/auth/me" | head -n 10

# Logy
docker logs --tail=50 hnefatafl-proxy
docker logs --tail=50 hnefatafl-blue 2>/dev/null || true
docker logs --tail=50 hnefatafl-green 2>/dev/null || true
```

### Časté závady
* **`502 Bad Gateway` na `5050`:** Nesedí cílový port v `proxy/nginx.conf` se skutečně běžícím kontejnerem (`5051` = blue, `5052` = green).
* **Chyba parsování `nginx.conf` nebo `deploy.sh`:** Typicky uříznutí při kopírování do terminálu; vždy ověř přes `nginx -t` a `bash -n deploy.sh`.
* **WebSocket `500` `ConnectionError` v logu:** Zkontroluj, že `useSocket.ts` má `transports: ["polling"], upgrade: false` a frontend je přebudovaný.
* **Odhlášení po přepnutí slotu:** Ověř stejný `SECRET_KEY` v obou slotech a správné nastavení `SameSite` / `Secure` cookies pro HTTPS.