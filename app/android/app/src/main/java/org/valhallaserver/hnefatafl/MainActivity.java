package org.valhallaserver.hnefatafl;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HnefataflEnginePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
