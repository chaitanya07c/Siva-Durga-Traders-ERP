package in.sivadurgatraders.bills;

import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.util.Base64;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.zip.GZIPInputStream;

/** Keeps the bill for a short time and opens WhatsApp with it. */
final class Bills {
    static final String AUTHORITY = "in.sivadurgatraders.bills.files";
    private static final int LARGEST = 10 * 1024 * 1024;
    private static final long DAY = 24L * 60 * 60 * 1000;

    private Bills() { }

    /** The 10 digits of an Indian mobile number, or null. */
    static String digits(String number) {
        if (number == null) return null;
        String digits = number.replaceAll("\\D", "").replaceFirst("^(91|0)(?=\\d{10}$)", "");
        return digits.matches("[6-9]\\d{9}") ? digits : null;
    }

    /** The PDF from the website: compressed with gzip, then written as URL-safe Base64. */
    static byte[] unpack(String packed) throws IOException {
        if (packed == null) throw new IOException("No PDF");
        byte[] zipped;
        try {
            zipped = Base64.decode(packed, Base64.URL_SAFE);
        } catch (IllegalArgumentException e) {
            throw new IOException("Damaged PDF", e);
        }
        ByteArrayOutputStream pdf = new ByteArrayOutputStream();
        try (GZIPInputStream in = new GZIPInputStream(new ByteArrayInputStream(zipped))) {
            byte[] buffer = new byte[8192];
            for (int n; (n = in.read(buffer)) > 0; ) {
                pdf.write(buffer, 0, n);
                if (pdf.size() > LARGEST) throw new IOException("PDF too large");
            }
        }
        byte[] bytes = pdf.toByteArray();
        if (bytes.length < 5 || !new String(bytes, 0, 5, "US-ASCII").equals("%PDF-")) throw new IOException("Not a PDF");
        return bytes;
    }

    private static File folder(Context context) {
        return new File(context.getCacheDir(), "bills");
    }

    /** Null when no such bill is kept. */
    static File file(Context context, String id) {
        if (id == null || !id.matches("\\d+")) return null;
        File file = new File(folder(context), id + ".pdf");
        return file.isFile() ? file : null;
    }

    /** Saves the bill where only this app can read it, and removes bills older than a day. */
    static Uri keep(Context context, byte[] pdf, String filename) throws IOException {
        File folder = folder(context);
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("No place for the bill");
        long now = System.currentTimeMillis();
        File[] old = folder.listFiles();
        if (old != null) for (File file : old) if (now - file.lastModified() > DAY) file.delete();

        File file = new File(folder, now + ".pdf");
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(pdf);
        }
        String name = filename == null ? "" : filename.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", " ").trim();
        if (name.isEmpty()) name = "Bill.pdf";
        if (!name.toLowerCase().endsWith(".pdf")) name += ".pdf";
        return new Uri.Builder().scheme("content").authority(AUTHORITY).appendPath(String.valueOf(now)).appendPath(name).build();
    }

    /** The WhatsApp on this phone: the normal one, else WhatsApp Business. Null when there is none. */
    static String whatsApp(Context context) {
        for (String name : new String[]{"com.whatsapp", "com.whatsapp.w4b"}) {
            try {
                context.getPackageManager().getPackageInfo(name, 0);
                return name;
            } catch (PackageManager.NameNotFoundException e) {
                // Try the next one.
            }
        }
        return null;
    }

    /**
     * "jid" is WhatsApp's own field for the person. WhatsApp does not document it. It worked on
     * WhatsApp 2.26.49.97 for a number saved in contacts. WhatsApp may ask who to send to instead.
     */
    static Intent send(String whatsApp, String digits, Uri bill) {
        Intent intent = new Intent(Intent.ACTION_SEND)
            .setType("application/pdf")
            .putExtra(Intent.EXTRA_STREAM, bill)
            .putExtra("jid", "91" + digits + "@s.whatsapp.net")
            .setPackage(whatsApp)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.setClipData(ClipData.newRawUri("bill", bill));
        return intent;
    }
}
