package org.valhallaserver.hnefatafl;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "HnefataflEngine")
public class HnefataflEnginePlugin extends Plugin {
    static {
        System.loadLibrary("hnefatafl_jni");
    }

    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private native String nativeExecute(String command);

    @PluginMethod
    public void execute(PluginCall call) {
        String command = call.getString("command", "");
        if (command == null || command.trim().isEmpty()) {
            call.reject("Missing command");
            return;
        }
        executor.execute(() -> {
            try {
                String result = nativeExecute(command);
                JSObject ret = new JSObject();
                ret.put("output", result);
                call.resolve(ret);
            } catch (Throwable t) {
                call.reject("Native engine error: " + t.getMessage());
            }
        });
    }
}
