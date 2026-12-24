package local.folio.reader;

import android.app.Activity;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import java.util.List;

/** Access to the files Folio keeps in the person's Google Drive, by the account on the tablet: Google allows no sign-in inside a WebView. */
@CapacitorPlugin(name = "Drive")
public class Drive extends Plugin {

    private ActivityResultLauncher<IntentSenderRequest> asking;
    private PluginCall waiting;

    @Override
    public void load() {
        asking = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), this::answered);
    }

    private AuthorizationClient client() {
        return Identity.getAuthorizationClient(getActivity());
    }

    /** ask: may Google show its own window? stale: a token that no longer works. */
    @PluginMethod
    public void token(PluginCall call) {
        String stale = call.getString("stale");
        if (stale == null) authorize(call);
        else client().clearToken(ClearTokenRequest.builder().setToken(stale).build()).addOnCompleteListener(done -> authorize(call));
    }

    private void authorize(PluginCall call) {
        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(List.of(new Scope("https://www.googleapis.com/auth/drive.file")))
            .build();
        client().authorize(request).addOnSuccessListener(result -> {
            if (!result.hasResolution()) give(call, result);
            else if (!Boolean.TRUE.equals(call.getBoolean("ask", false))) call.reject("Sign in again", "signin");
            else {
                waiting = call;
                asking.launch(new IntentSenderRequest.Builder(result.getPendingIntent().getIntentSender()).build());
            }
        }).addOnFailureListener(e -> fail(call, e));
    }

    private void answered(ActivityResult result) {
        PluginCall call = waiting;
        waiting = null;
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            call.reject("Not signed in", "signin");
            return;
        }
        try {
            give(call, client().getAuthorizationResultFromIntent(result.getData()));
        } catch (ApiException e) {
            fail(call, e);
        }
    }

    private void give(PluginCall call, AuthorizationResult result) {
        if (result.getAccessToken() == null) call.reject("Google gave no access", "signin");
        else call.resolve(new JSObject().put("token", result.getAccessToken()));
    }

    private void fail(PluginCall call, Exception e) {
        int code = e instanceof ApiException ? ((ApiException) e).getStatusCode() : CommonStatusCodes.INTERNAL_ERROR;
        boolean offline = code == CommonStatusCodes.NETWORK_ERROR || code == CommonStatusCodes.TIMEOUT;
        call.reject("Google: " + CommonStatusCodes.getStatusCodeString(code), offline ? "offline" : "google", e);
    }
}
