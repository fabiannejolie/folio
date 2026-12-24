package local.folio.reader;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;

/**
 * PDFs from the rest of Android: "open with", "share" and a chosen folder. Only their addresses cross to the page,
 * which reads them itself (Capacitor serves content: addresses), so nothing is copied.
 */
@CapacitorPlugin(name = "Incoming")
public class Incoming extends Plugin {

    private final List<JSObject> waiting = new ArrayList<>();

    @Override
    public void load() {
        receive(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        receive(intent);
    }

    private void receive(Intent intent) {
        if (intent == null || intent.getBooleanExtra("folio.taken", false)) return;
        // (opening the app again from Recents hands over the same intent once more)
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        List<Uri> uris = new ArrayList<>();
        String action = intent.getAction();
        if (Intent.ACTION_VIEW.equals(action)) uris.add(intent.getData());
        else if (Intent.ACTION_SEND.equals(action)) uris.add(IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class));
        else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            List<Uri> many = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (many != null) uris.addAll(many);
        } else return;
        intent.putExtra("folio.taken", true);
        boolean any = false;
        for (Uri uri : uris) {
            // only what another app hands over through a provider: never a path into our own files
            if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) continue;
            synchronized (waiting) {
                waiting.add(file(uri, nameOf(uri)));
            }
            any = true;
        }
        if (any) notifyListeners("incoming", new JSObject());
    }

    private static JSObject file(Uri uri, String name) {
        return new JSObject().put("uri", uri.toString()).put("name", name);
    }

    private String nameOf(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (RuntimeException e) {
            // (a provider that won't say: the address's last part will do)
        }
        String last = uri.getLastPathSegment();
        return last == null ? "Book.pdf" : last;
    }

    @PluginMethod
    public void space(PluginCall call) {
        call.resolve(new JSObject().put("free", getContext().getFilesDir().getUsableSpace()));
    }

    @PluginMethod
    public void take(PluginCall call) {
        JSArray files = new JSArray();
        synchronized (waiting) {
            for (JSObject f : waiting) files.put(f);
            waiting.clear();
        }
        call.resolve(new JSObject().put("files", files));
    }

    /** "Save as": Android asks where, and the file waiting in the app's cache is copied there. */
    @PluginMethod
    public void save(PluginCall call) {
        Intent ask = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("type", "application/octet-stream"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name"));
        startActivityForResult(call, ask, "saved");
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        Uri to = data.getData();
        getBridge().execute(() -> {
            ContentResolver resolver = getContext().getContentResolver();
            try (OutputStream out = resolver.openOutputStream(to, "wt")) {
                Files.copy(new File(getContext().getCacheDir(), call.getString("path")).toPath(), out);
            } catch (IOException | RuntimeException e) {
                try {
                    DocumentsContract.deleteDocument(resolver, to); // (half a backup is worse than none)
                } catch (FileNotFoundException | RuntimeException ignored) {
                    // the provider won't delete: the message below still says it failed
                }
                call.reject("The file could not be saved", e);
                return;
            }
            call.resolve(new JSObject().put("saved", true));
        });
    }

    @PluginMethod
    public void pickFolder(PluginCall call) {
        startActivityForResult(call, new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), "picked");
    }

    @ActivityCallback
    private void picked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve(new JSObject().put("cancelled", true));
            return;
        }
        Uri tree = data.getData();
        getBridge().execute(() -> {
            try {
                JSArray files = new JSArray();
                String id = DocumentsContract.getTreeDocumentId(tree);
                walk(tree, id, nameOf(DocumentsContract.buildDocumentUriUsingTree(tree, id)), files);
                call.resolve(new JSObject().put("files", files));
            } catch (RuntimeException e) {
                call.reject("Can't read that folder", e);
            }
        });
    }

    private void walk(Uri tree, String id, String path, JSArray out) {
        String[] columns = { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE };
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, id);
        try (Cursor c = getContext().getContentResolver().query(children, columns, null, null, null)) {
            while (c != null && c.moveToNext()) {
                String child = c.getString(0);
                String name = c.getString(1);
                String type = c.getString(2);
                if (name == null || name.startsWith(".")) continue;
                if (Document.MIME_TYPE_DIR.equals(type)) walk(tree, child, path + "/" + name, out);
                else if ("application/pdf".equals(type) || name.toLowerCase().endsWith(".pdf")) {
                    out.put(file(DocumentsContract.buildDocumentUriUsingTree(tree, child), name).put("rel", path + "/" + name));
                }
            }
        }
    }
}
