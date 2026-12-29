package in.sivadurgatraders.bills;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.provider.ContactsContract;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/** What the app's icon opens: how to use it, and a way to save the last shop in contacts. */
public class MainActivity extends Activity {
    static final String ERP = "https://siva-durga-traders-erp.vercel.app/";

    private TextView last;
    private Button save;

    private static SharedPreferences saved(Context context) {
        return context.getSharedPreferences("last", MODE_PRIVATE);
    }

    static void remember(Context context, String shop, String digits) {
        saved(context).edit().putString("shop", shop == null ? "" : shop).putString("number", digits).commit();
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.setPadding(dp(20), dp(16), dp(20), dp(24));

        page.addView(text("This app works together with your ERP. You do not need to open it.", 18, true));
        page.addView(text("In the ERP on this phone: open Settings, find \"WhatsApp Bills app\" and tap Turn on. "
            + "After that, Share via WhatsApp on a shop's bill opens that shop's chat with the PDF ready.", 17, false));
        page.addView(text("ఈ యాప్ మీ ERP తో కలిసి పనిచేస్తుంది. ERP సెట్టింగ్స్‌లో \"WhatsApp Bills యాప్\" ఆన్ చేయండి.", 17, false));
        page.addView(button("Open the ERP", new View.OnClickListener() {
            @Override public void onClick(View view) { open(new Intent(Intent.ACTION_VIEW, Uri.parse(ERP))); }
        }));

        page.addView(text("If WhatsApp asks who to send to, that shop is not saved in this phone's contacts. Save it once and it will open directly next time.", 17, false));
        page.addView(text("వాట్సాప్ ఎవరికి పంపాలి అని అడిగితే, ఆ షాపు నంబర్‌ను మీ ఫోన్ కాంటాక్ట్స్‌లో సేవ్ చేయండి.", 17, false));
        last = text("", 17, true);
        page.addView(last);
        save = button("Save this shop in contacts", new View.OnClickListener() {
            @Override public void onClick(View view) { open(contact()); }
        });
        page.addView(save);

        ScrollView scroll = new ScrollView(this);
        scroll.setFitsSystemWindows(true);
        scroll.addView(page);
        setContentView(scroll);
    }

    @Override protected void onResume() {
        super.onResume();
        String number = saved(this).getString("number", "");
        int shown = number.isEmpty() ? View.GONE : View.VISIBLE;
        last.setText("Last bill: " + saved(this).getString("shop", "") + " " + number);
        last.setVisibility(shown);
        save.setVisibility(shown);
    }

    /** The phone's own "new contact" page, filled in. The person saves it there. */
    private Intent contact() {
        return new Intent(ContactsContract.Intents.Insert.ACTION)
            .setType(ContactsContract.RawContacts.CONTENT_TYPE)
            .putExtra(ContactsContract.Intents.Insert.NAME, saved(this).getString("shop", ""))
            .putExtra(ContactsContract.Intents.Insert.PHONE, "+91" + saved(this).getString("number", ""))
            .putExtra(ContactsContract.Intents.Insert.PHONE_TYPE, ContactsContract.CommonDataKinds.Phone.TYPE_MOBILE);
    }

    private void open(Intent intent) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "This phone has no app to open that.", Toast.LENGTH_LONG).show();
        }
    }

    private Button button(String words, View.OnClickListener onClick) {
        Button button = new Button(this);
        button.setText(words);
        button.setTextSize(18);
        button.setAllCaps(false);
        button.setTextColor(Color.WHITE);
        button.getBackground().setTint(Color.rgb(21, 128, 61));
        button.setOnClickListener(onClick);
        LinearLayout.LayoutParams size = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(58));
        size.topMargin = dp(8);
        size.bottomMargin = dp(16);
        button.setLayoutParams(size);
        return button;
    }

    private TextView text(String words, int size, boolean bold) {
        TextView view = new TextView(this);
        view.setText(words);
        view.setTextSize(size);
        view.setTextColor(Color.rgb(30, 41, 59));
        view.setPadding(0, dp(6), 0, dp(6));
        if (bold) view.setTypeface(Typeface.DEFAULT_BOLD);
        return view;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
