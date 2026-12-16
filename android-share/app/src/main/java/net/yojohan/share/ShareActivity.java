package net.yojohan.share;
import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.widget.Toast;
import android.widget.TextView;
import android.view.Gravity;
import java.util.regex.Pattern;
import java.util.regex.Matcher;
public class ShareActivity extends Activity {
 private static final Pattern POST = Pattern.compile("(?i)https://(?:www\\.|mobile\\.)?(?:x\\.com|twitter\\.com)/(?:[a-z0-9_]+/status/|i/web/status/)([1-9][0-9]{0,19})(?![0-9])");
 @Override public void onCreate(Bundle state) {
  super.onCreate(state);
  Intent intent = getIntent();
  if (Intent.ACTION_SEND.equals(intent.getAction())) {
   CharSequence shared = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
   Matcher m = POST.matcher(shared == null ? "" : shared);
   if (m.find()) {
    try {
     startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://yojohan.net/feed/#android-share-x="+m.group(1))));
    } catch (android.content.ActivityNotFoundException e) {
     Toast.makeText(this, "No hay navegador disponible.", Toast.LENGTH_LONG).show();
    }
   } else { Toast.makeText(this, "No se encontró un enlace válido de X.", Toast.LENGTH_LONG).show(); }
   finish(); return;
  }
  TextView text = new TextView(this); text.setGravity(Gravity.CENTER); text.setPadding(32,32,32,32);
  text.setText("yojohan. Share\n\nCompartí un tweet desde X para probar la recepción.\nConfirmá la publicación en tu sesión de yojohan.");
  setContentView(text);
 }
}