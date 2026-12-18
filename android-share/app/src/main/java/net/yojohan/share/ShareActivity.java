package net.yojohan.share;
import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.view.MotionEvent;
import android.view.WindowManager;
import android.os.Build;
import android.widget.*;
import android.text.InputType;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import java.net.*;
import java.nio.charset.StandardCharsets;
public class ShareActivity extends Activity {
 private static final String ALIAS="yojohan-share-v1";

 private javax.crypto.SecretKey key() throws Exception {
  KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
  if(!ks.containsAlias(ALIAS)){KeyGenerator g=KeyGenerator.getInstance("AES","AndroidKeyStore");g.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());g.generateKey();}
  return (javax.crypto.SecretKey)ks.getKey(ALIAS,null);
 }
 private void save(String token)throws Exception{
  Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
  getPreferences(0).edit().putString("iv",Base64.encodeToString(c.getIV(),Base64.NO_WRAP)).putString("token",Base64.encodeToString(c.doFinal(token.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP)).apply();
 }
 private String token()throws Exception{
  String t=getPreferences(0).getString("token",null);if(t==null)return null;
  Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(getPreferences(0).getString("iv",""),Base64.NO_WRAP)));
  return new String(c.doFinal(Base64.decode(t,Base64.NO_WRAP)),StandardCharsets.UTF_8);
 }
 private void setup(String pending){
  LinearLayout layout=new LinearLayout(this);layout.setOrientation(1);layout.setPadding(32,48,32,32);
  TextView title=new TextView(this);title.setText(BuildConfig.STAGING_SHARE?"yojohan. Share TEST — Vincular dispositivo de prueba":"yojohan. Share — Vincular dispositivo");layout.addView(title);
  EditText input=new EditText(this);input.setHint("Clave de vinculación");input.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);layout.addView(input);
  Button save=new Button(this);save.setText("Guardar clave");layout.addView(save);
  save.setFilterTouchesWhenObscured(true);input.setFilterTouchesWhenObscured(true);
  save.setOnClickListener(v->{String t=input.getText().toString().trim();if(!t.matches("[a-f0-9]{64}")){input.setError("Clave inválida");return;}try{save(t);input.setText("");if(pending!=null)confirm(pending,t);else{Toast.makeText(this,"Clave guardada",Toast.LENGTH_SHORT).show();finish();}}catch(Exception e){input.setError("No se pudo guardar");}});
  Button clear=new Button(this);clear.setText("Desvincular este dispositivo");layout.addView(clear);clear.setOnClickListener(v->{getPreferences(0).edit().clear().apply();finish();});setContentView(layout);
 }
 // Every incoming share is untrusted, including links claiming to come from X.
 // ACTION_SEND/referrer/package extras cannot prove that the user initiated the share.
 // Only an explicit, unobscured tap on this screen can authorize a network write.
 private void confirm(String id,String token){
  LinearLayout layout=new LinearLayout(this);layout.setOrientation(1);layout.setPadding(32,48,32,32);
  TextView title=new TextView(this);title.setText(BuildConfig.STAGING_SHARE?"TEST — Publicar solo en el Feed de prueba.":"Publicar en el Feed público de yojohan.");layout.addView(title);
  TextView link=new TextView(this);link.setText("https://x.com/i/web/status/"+id);layout.addView(link);
  Button send=new Button(this){
   @Override public boolean onFilterTouchEventForSecurity(MotionEvent event){
    return (event.getFlags() & (MotionEvent.FLAG_WINDOW_IS_OBSCURED|MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED))==0&&super.onFilterTouchEventForSecurity(event);
   }
  };
  send.setText("Publicar");send.setFilterTouchesWhenObscured(true);layout.addView(send);
  Button cancel=new Button(this);cancel.setText("Cancelar");layout.addView(cancel);
  cancel.setOnClickListener(v->finish());
  send.setOnClickListener(v->{send.setEnabled(false);publish(id,token);});setContentView(layout);
 }
 private void publish(String id,String token){
  TextView status=new TextView(this);status.setText("Publicando en yojohan…");status.setPadding(32,48,32,32);setContentView(status);
  new Thread(()->{int result=0;HttpURLConnection c=null;try{
   c=(HttpURLConnection)new URL(BuildConfig.SHARE_ENDPOINT).openConnection();
   c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(15000);c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Authorization","Bearer "+token);c.setRequestProperty("Content-Type","application/json");
   byte[] data=("{\"tweetId\":\""+id+"\"}").getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(data.length);try(java.io.OutputStream out=c.getOutputStream()){out.write(data);}result=c.getResponseCode();
  }catch(Exception ignored){}finally{if(c!=null)c.disconnect();}
  final int http=result;runOnUiThread(()->{if(http==200){Toast.makeText(this,BuildConfig.STAGING_SHARE?"Publicado en el Feed de prueba":"Publicado en yojohan",Toast.LENGTH_SHORT).show();finish();}else if(http==403){Toast.makeText(this,"Clave rechazada",Toast.LENGTH_LONG).show();setup(id);}else{status.setText("No se pudo publicar ("+http+"). Volvé a compartir para reintentar.");status.setOnClickListener(v->finish());}});
  }).start();
 }
 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
  if(Build.VERSION.SDK_INT>=31)getWindow().setHideOverlayWindows(true);
  Intent i=getIntent();String id=null;
  if(Intent.ACTION_SEND.equals(i.getAction())){
   try{id=ShareInput.tweetId(i.getType(),i.getCharSequenceExtra(Intent.EXTRA_TEXT));}catch(RuntimeException ignored){}
   if(id==null){Toast.makeText(this,"Enlace inválido o ambiguo de X",Toast.LENGTH_SHORT).show();finish();return;}
  }else if(!Intent.ACTION_MAIN.equals(i.getAction())){
   finish();return;
  }
  try{String t=token();if(id!=null&&t!=null){confirm(id,t);return;}}catch(Exception ignored){}
  setup(id);
 }
}
