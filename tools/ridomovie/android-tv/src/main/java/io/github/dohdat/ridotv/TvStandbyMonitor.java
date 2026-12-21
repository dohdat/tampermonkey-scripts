package io.github.dohdat.ridotv;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.hardware.display.DisplayManager;
import android.os.PowerManager;
import android.view.Display;

final class TvStandbyMonitor implements DisplayManager.DisplayListener, AutoCloseable {
    private final Context context;
    private final PowerManager power;
    private final DisplayManager displays;
    private final Runnable onStandby;
    private final Runnable onWake;
    private final BroadcastReceiver powerEvents = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            // A delayed off broadcast still invalidates the old screen.
            if (Intent.ACTION_SCREEN_OFF.equals(intent.getAction())) onStandby.run();
            update();
        }
    };

    TvStandbyMonitor(Context context, Runnable onStandby, Runnable onWake) {
        this.context = context;
        this.onStandby = onStandby;
        this.onWake = onWake;
        power = context.getSystemService(PowerManager.class);
        displays = context.getSystemService(DisplayManager.class);
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_SCREEN_ON);
        context.registerReceiver(powerEvents, filter);
        displays.registerDisplayListener(this, null);
    }

    boolean isAwake() {
        Display display = displays.getDisplay(Display.DEFAULT_DISPLAY);
        int state = display == null ? Display.STATE_UNKNOWN : display.getState();
        return power.isInteractive() && (state == Display.STATE_ON || state == Display.STATE_UNKNOWN);
    }

    private void update() {
        if (isAwake()) onWake.run();
        else onStandby.run();
    }

    @Override public void onDisplayAdded(int id) { onDisplayChanged(id); }

    @Override public void onDisplayRemoved(int id) { onDisplayChanged(id); }

    @Override public void onDisplayChanged(int id) {
        if (id == Display.DEFAULT_DISPLAY) update();
    }

    @Override public void close() {
        displays.unregisterDisplayListener(this);
        context.unregisterReceiver(powerEvents);
    }
}
