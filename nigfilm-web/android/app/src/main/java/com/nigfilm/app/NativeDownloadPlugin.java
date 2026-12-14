package com.nigfilm.app;

import android.app.DownloadManager;
import android.content.Context;
import android.net.Uri;
import android.os.Environment;
import android.webkit.CookieManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeDownload")
public class NativeDownloadPlugin extends Plugin {

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("Babu link na download.");
            return;
        }
        String title = call.getString("title", "NIGFILM");
        String filename = call.getString("filename", "");
        if (filename == null || filename.trim().isEmpty()) filename = title + ".mp4";
        filename = filename.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        if (!filename.toLowerCase().matches(".*\\.(mp4|mkv|mov|webm|m4v)$")) filename += ".mp4";

        DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        if (dm == null) {
            call.reject("Download manager babu.");
            return;
        }

        try {
            long id = dm.enqueue(buildRequest(url, title, filename, true));
            JSObject ret = new JSObject();
            ret.put("id", id);
            ret.put("location", "Downloads/NIGFILM/" + filename);
            call.resolve(ret);
        } catch (Exception publicDirError) {
            try {
                long id = dm.enqueue(buildRequest(url, title, filename, false));
                JSObject ret = new JSObject();
                ret.put("id", id);
                ret.put("location", "app");
                call.resolve(ret);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "An kasa fara download.");
            }
        }
    }

    private DownloadManager.Request buildRequest(String url, String title, String filename, boolean publicDir) {
        DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
        r.setTitle(title);
        r.setDescription("NIGFILM");
        r.setMimeType("video/mp4");
        r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        r.setAllowedOverMetered(true);
        r.setAllowedOverRoaming(true);
        String cookies = CookieManager.getInstance().getCookie(url);
        if (cookies != null) r.addRequestHeader("Cookie", cookies);
        if (publicDir) {
            r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, "NIGFILM/" + filename);
        } else {
            r.setDestinationInExternalFilesDir(getContext(), Environment.DIRECTORY_MOVIES, filename);
        }
        return r;
    }
}
