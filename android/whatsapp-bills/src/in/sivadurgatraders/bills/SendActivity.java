package in.sivadurgatraders.bills;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;
import android.widget.Toast;

import java.io.IOException;

/** Takes a bill from the website, opens the shop's WhatsApp chat with it, and closes. It draws nothing. */
public class SendActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state == null) send(getIntent());
        finish();
    }

    private void send(Intent request) {
        String digits = Bills.digits(request.getStringExtra("number"));
        String whatsApp = Bills.whatsApp(this);
        if (digits == null) {
            tell("The shop's number is not a 10 digit mobile number.");
            return;
        }
        if (whatsApp == null) {
            tell("WhatsApp is not on this phone.");
            return;
        }
        try {
            byte[] pdf = Bills.unpack(request.getStringExtra("pdf"));
            startActivity(Bills.send(whatsApp, digits, Bills.keep(this, pdf, request.getStringExtra("file"))));
            MainActivity.remember(this, request.getStringExtra("shop"), digits);
        } catch (IOException e) {
            Log.w("WhatsAppBills", "The bill could not be read", e);
            tell("The bill could not be read. Please try again.");
        } catch (ActivityNotFoundException | SecurityException e) {
            Log.w("WhatsAppBills", "WhatsApp did not open", e);
            tell("WhatsApp did not open the bill.");
        }
    }

    private void tell(String words) {
        Toast.makeText(this, words, Toast.LENGTH_LONG).show();
    }
}
