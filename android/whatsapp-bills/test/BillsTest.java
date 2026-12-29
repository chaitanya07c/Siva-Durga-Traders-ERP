package in.sivadurgatraders.bills;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import java.io.*;
import java.nio.file.*;
import java.util.*;

import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowToast;

/** Runs the app on a simulated Android with links made by the website (-Dlinks=folder of name.link and name.pdf). */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 27)
public class BillsTest {
    private static String read(Path path) throws IOException { return new String(Files.readAllBytes(path), "UTF-8"); }

    private static void install(String name) {
        PackageInfo info = new PackageInfo();
        info.packageName = name;
        shadowOf(RuntimeEnvironment.application.getPackageManager()).addPackage(info);
    }

    private static Intent open(Intent request) {
        SendActivity activity = Robolectric.buildActivity(SendActivity.class, request).create().get();
        assertTrue(activity.isFinishing());
        return shadowOf(activity).getNextStartedActivity();
    }

    private static Intent link(Path path) throws Exception { return Intent.parseUri(read(path), Intent.URI_INTENT_SCHEME); }

    private static byte[] bytes(BillProvider provider, Uri uri) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (FileInputStream in = new FileInputStream(provider.openFile(uri, "r").getFileDescriptor())) {
            for (int b; (b = in.read()) >= 0; ) out.write(b);
        }
        return out.toByteArray();
    }

    @Test public void linksFromTheWebsite() throws Exception {
        install("com.whatsapp");
        BillProvider provider = Robolectric.setupContentProvider(BillProvider.class, Bills.AUTHORITY);
        int count = 0;
        try (DirectoryStream<Path> links = Files.newDirectoryStream(Paths.get(System.getProperty("links")), "*.link")) {
            for (Path path : links) {
                Intent request = link(path);
                assertEquals("erp-whatsapp-bill", request.getScheme());
                assertEquals("send", request.getData().getHost());
                assertEquals(Intent.ACTION_VIEW, request.getAction());
                Intent sent = open(request);
                assertEquals(Intent.ACTION_SEND, sent.getAction());
                assertEquals("com.whatsapp", sent.getPackage());
                assertEquals("application/pdf", sent.getType());
                assertEquals("91" + request.getStringExtra("number") + "@s.whatsapp.net", sent.getStringExtra("jid"));
                assertTrue((sent.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0);
                Uri bill = sent.getParcelableExtra(Intent.EXTRA_STREAM);
                assertEquals(bill, sent.getClipData().getItemAt(0).getUri());
                assertArrayEquals(Files.readAllBytes(Paths.get(path.toString().replace(".link", ".pdf"))), bytes(provider, bill));
                Cursor cursor = provider.query(bill, null, null, null, null);
                assertTrue(cursor.moveToFirst());
                assertEquals(request.getStringExtra("file"), cursor.getString(cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)));
                System.out.println(path.getFileName() + " -> " + sent.getStringExtra("jid") + ", " + cursor.getString(0) + ", " + cursor.getLong(1) + " bytes");
                count++;
                Thread.sleep(2); // Bills are kept by the time they came.
            }
        }
        assertTrue(count > 0);

        MainActivity main = Robolectric.buildActivity(MainActivity.class).create().start().resume().get();
        List<View> views = new ArrayList<>();
        collect(main.findViewById(android.R.id.content), views);
        for (View view : views) if (view instanceof TextView && ((TextView) view).getText().toString().startsWith("Save this shop")) {
            assertEquals(View.VISIBLE, view.getVisibility());
            view.performClick();
        }
        Intent contact = shadowOf(main).getNextStartedActivity();
        assertEquals(Intent.ACTION_INSERT, contact.getAction());
        System.out.println("contact " + contact.getExtras());
    }

    private static void collect(View view, List<View> into) {
        into.add(view);
        if (view instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) view).getChildCount(); i++) collect(((ViewGroup) view).getChildAt(i), into);
    }

    private static Intent request(String number, String pdf) {
        return new Intent(Intent.ACTION_VIEW, Uri.parse("erp-whatsapp-bill://send")).putExtra("number", number).putExtra("pdf", pdf);
    }

    @Test public void refusesWhatIsNotABill() throws Exception {
        install("com.whatsapp");
        String zippedText = "H4sIAAAAAAAAA8tIzcnJBwCGphA2BQAAAA"; // "hello"
        for (String pdf : new String[]{null, "", "not base64 !!", "AAAA", zippedText}) {
            ShadowToast.reset();
            assertNull(open(request("9876543210", pdf)));
            assertEquals("The bill could not be read. Please try again.", ShadowToast.getTextOfLatestToast());
        }
        for (String number : new String[]{null, "", "12345", "98765432101", "abc"}) {
            ShadowToast.reset();
            assertNull(open(request(number, zippedText)));
            assertTrue(ShadowToast.getTextOfLatestToast().contains("10 digit"));
        }
    }

    @Test public void saysWhenThereIsNoWhatsApp() {
        assertNull(open(request("9876543210", "x")));
        assertEquals("WhatsApp is not on this phone.", ShadowToast.getTextOfLatestToast());
    }

    @Test public void usesWhatsAppBusinessWhenItIsTheOnlyOne() throws Exception {
        install("com.whatsapp.w4b");
        assertEquals("com.whatsapp.w4b", Bills.whatsApp(RuntimeEnvironment.application));
        install("com.whatsapp");
        assertEquals("com.whatsapp", Bills.whatsApp(RuntimeEnvironment.application));
    }

    @Test public void givesOutOnlyBills() throws Exception {
        BillProvider provider = Robolectric.setupContentProvider(BillProvider.class, Bills.AUTHORITY);
        Uri bill = Bills.keep(RuntimeEnvironment.application, "%PDF-1".getBytes(), "../a/b:c");
        assertEquals(".. a b c.pdf", bill.getLastPathSegment());
        assertEquals("%PDF-1", new String(bytes(provider, bill)));
        for (String path : new String[]{"/", "/1", "/999/x.pdf", "/..%2F..%2Fshared_prefs%2Flast/x", "/" + bill.getPathSegments().get(0)}) {
            Uri uri = Uri.parse("content://" + Bills.AUTHORITY + path);
            try { provider.openFile(uri, "r"); fail(path); } catch (FileNotFoundException expected) { }
            assertEquals(0, provider.query(uri, null, null, null, null).getCount());
        }
        try { provider.openFile(bill, "rw"); fail(); } catch (FileNotFoundException expected) { }
    }

    @Test public void removesOldBills() throws Exception {
        File folder = new File(RuntimeEnvironment.application.getCacheDir(), "bills");
        Bills.keep(RuntimeEnvironment.application, "%PDF-1".getBytes(), "old.pdf");
        File old = folder.listFiles()[0];
        assertTrue(old.setLastModified(System.currentTimeMillis() - 2L * 24 * 60 * 60 * 1000));
        Thread.sleep(2);
        Bills.keep(RuntimeEnvironment.application, "%PDF-1".getBytes(), "new.pdf");
        assertFalse(old.exists());
        assertEquals(1, folder.listFiles().length);
    }
}
