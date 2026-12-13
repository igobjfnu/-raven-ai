package com.noorai.chatnova

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import android.util.Base64
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Photo
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

private const val CHAT_API = "https://raven-ai.yidk508.workers.dev/api/chat"
private data class Message(val role:String,val text:String,val image:String="",val generated:String="",val provider:String="")
private fun historyToJson(list:List<Message>)=JSONArray().apply { list.forEach { put(JSONObject().put("role",it.role).put("content",it.text).put("image",it.image).put("generated",it.generated).put("provider",it.provider)) } }.toString()
private fun historyFromJson(raw:String):List<Message> = try { val a=JSONArray(raw); (0 until a.length()).map { val o=a.getJSONObject(it); Message(o.optString("role"),o.optString("content"),o.optString("image"),o.optString("generated"),o.optString("provider")) } } catch (_:Exception) { emptyList() }

class MainActivity:ComponentActivity() {
    override fun onCreate(savedInstanceState:Bundle?) { super.onCreate(savedInstanceState); setContent { ChatNovaApp() } }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChatNovaApp() {
    val context= LocalContext.current
    val prefs= remember { context.getSharedPreferences("chatnova_native",0) }
    val scope= rememberCoroutineScope()
    var messages by remember { mutableStateOf(historyFromJson(prefs.getString("history","[]") ?: "[]")) }
    var text by remember { mutableStateOf("") }
    var providerMode by remember { mutableStateOf(prefs.getString("provider","auto") ?: "auto") }
    var settings by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var imageData by remember { mutableStateOf("") }
    var attachment by remember { mutableStateOf("") }
    var tts by remember { mutableStateOf<TextToSpeech?>(null) }
    fun save() { prefs.edit().putString("history",historyToJson(messages)).putString("provider",providerMode).apply() }
    DisposableEffect(Unit) { tts=TextToSpeech(context) { if(it==TextToSpeech.SUCCESS) tts?.language=Locale("ar") }; onDispose { tts?.shutdown(); tts=null } }
    val imagePicker= rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri:Uri? ->
        if(uri!=null) scope.launch { imageData=withContext(Dispatchers.IO) { context.contentResolver.openInputStream(uri)?.use { stream -> val bytes=stream.readBytes(); val mime=context.contentResolver.getType(uri) ?: "image/jpeg"; "data:$mime;base64,"+Base64.encodeToString(bytes,Base64.NO_WRAP) } ?: "" } }
    }
    val filePicker= rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri:Uri? ->
        if(uri!=null) scope.launch { attachment=withContext(Dispatchers.IO) { context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText().take(10000) } ?: "" } }
    }
    val voicePicker= rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val words=result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
        if(!words.isNullOrBlank()) text=listOf(text,words).filter { it.isNotBlank() }.joinToString(" ")
    }
    suspend fun sendMessage() {
        val prompt=text.trim()
        if((prompt.isEmpty() && imageData.isEmpty()) || busy) return
        val userContent=(prompt.ifEmpty { "حلّل هذه الصورة" }) + if(attachment.isNotBlank()) "\n\nمحتوى الملف المرفق:\n$attachment" else ""
        val sentImage=imageData
        messages=messages+Message("user",userContent,image=sentImage)
        text=""; imageData=""; attachment=""; busy=true; error=""; save()
        try {
            val result=withContext(Dispatchers.IO) {
                val connection=URL(CHAT_API).openConnection() as HttpURLConnection
                connection.requestMethod="POST"; connection.connectTimeout=20000; connection.readTimeout=90000; connection.doOutput=true
                connection.setRequestProperty("Content-Type","application/json; charset=utf-8")
                val apiMessages=JSONArray()
                messages.takeLast(22).forEach { apiMessages.put(JSONObject().put("role",it.role).put("content",it.text)) }
                val payload=JSONObject().put("providerMode",providerMode).put("messages",apiMessages).put("imageData",sentImage)
                connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
                val status=connection.responseCode
                val stream=if(status in 200..299) connection.inputStream else connection.errorStream
                val raw=stream.bufferedReader().use { it.readText() }; connection.disconnect()
                val json=JSONObject(raw)
                if(status !in 200..299) throw IllegalStateException(json.optString("error","تعذر الاتصال بالخدمة ($status)"))
                json
            }
            messages=messages+Message("assistant",result.optString("reply","لم يصل رد صالح."),generated=result.optString("generatedImage",""),provider=result.optString("provider","ChatNova"))
            save()
        } catch(e:Exception) { error=e.message ?: "حدث خطأ غير متوقع." }
        finally { busy=false }
    }

    MaterialTheme(colorScheme=darkColorScheme(primary=Color(0xFF8B5CF6),background=Color(0xFF080B14),surface=Color(0xFF111827))) {
        Scaffold(
            topBar={ TopAppBar(
                title={ Column { Text("ChatNova",fontWeight=FontWeight.Bold); Text("BY NOORAI",fontSize=10.sp,color=Color(0xFF67E8F9)) } },
                actions={
                    IconButton(onClick={ messages=emptyList(); save() }) { Icon(Icons.Default.Add,"محادثة جديدة") }
                    IconButton(onClick={settings=true}) { Icon(Icons.Default.Settings,"الإعدادات") }
                },
                colors=TopAppBarDefaults.topAppBarColors(containerColor=Color(0xFF080B14),titleContentColor=Color.White)
            ) },
            bottomBar={
                Column(Modifier.fillMaxWidth().background(Color(0xFF0D1320)).padding(8.dp)) {
                    if(imageData.isNotBlank()) Text("تم إرفاق صورة",color=Color.Cyan,fontSize=12.sp)
                    if(attachment.isNotBlank()) Text("تم إرفاق ملف نصي",color=Color.Cyan,fontSize=12.sp)
                    Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(3.dp)) {
                        IconButton(onClick={imagePicker.launch("image/*")}) { Icon(Icons.Default.Photo,"صورة",tint=Color.White) }
                        IconButton(onClick={filePicker.launch(arrayOf("text/*","application/json","application/pdf"))}) { Icon(Icons.Default.AttachFile,"ملف",tint=Color.White) }
                        IconButton(onClick={
                            val intent=Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE,"ar-IQ")
                            try { voicePicker.launch(intent) } catch(_:Exception) { error="الإملاء الصوتي غير متاح على هذا الجهاز." }
                        }) { Icon(Icons.Default.Mic,"إملاء صوتي",tint=Color.White) }
                        BasicTextField(value=text,onValueChange={text=it},modifier=Modifier.weight(1f).background(Color(0xFF1B2435),RoundedCornerShape(24.dp)).padding(horizontal=14.dp,vertical=13.dp),textStyle=androidx.compose.ui.text.TextStyle(color=Color.White,fontSize=15.sp,textDirection=TextDirection.ContentOrRtl),decorationBox={ inner -> if(text.isEmpty()) Text("اكتب رسالتك إلى ChatNova...",color=Color.Gray); inner() })
                        IconButton(enabled=!busy,onClick={scope.launch { sendMessage() }}) { if(busy) CircularProgressIndicator(Modifier.size(20.dp),strokeWidth=2.dp) else Icon(Icons.Default.ArrowUpward,"إرسال",tint=Color.White) }
                    }
                }
            },
            containerColor=Color(0xFF080B14)
        ) { padding ->
            LazyColumn(Modifier.fillMaxSize().padding(padding).padding(horizontal=8.dp),verticalArrangement=Arrangement.spacedBy(10.dp),contentPadding=PaddingValues(vertical=14.dp)) {
                if(messages.isEmpty()) item { Text("هلا بيك! أنا ChatNova، مساعدك الذكي من Noorai.\nأگدر أساعدك بالكتابة والبرمجة والترجمة والتعلّم والتحليل.",modifier=Modifier.fillMaxWidth(),color=Color.White,fontSize=17.sp,style=androidx.compose.ui.text.TextStyle(textDirection=TextDirection.ContentOrRtl)) }
                itemsIndexed(messages) { _,message ->
                    Column(Modifier.fillMaxWidth(),horizontalAlignment=if(message.role=="user") Alignment.End else Alignment.Start) {
                        Surface(
                            modifier=if(message.role=="assistant") Modifier.fillMaxWidth() else Modifier.wrapContentWidth(),
                            color=if(message.role=="user") Color(0xFF26334B) else Color(0xFF111827),
                            shape=RoundedCornerShape(18.dp)
                        ) {
                            Column((if(message.role=="assistant") Modifier.fillMaxWidth() else Modifier.wrapContentWidth()).padding(horizontal=14.dp,vertical=12.dp)) {
                                Text(message.text,modifier=Modifier.fillMaxWidth(),color=Color.White,fontSize=16.sp,lineHeight=25.sp,textAlign=TextAlign.Start,style=androidx.compose.ui.text.TextStyle(textDirection=TextDirection.ContentOrRtl))
                                if(message.image.isNotBlank()) ChatImage(message.image)
                                if(message.generated.isNotBlank()) ChatImage(message.generated)
                                if(message.provider.isNotBlank()) Text(message.provider,color=Color(0xFF67E8F9),fontSize=11.sp,modifier=Modifier.padding(top=8.dp))
                                if(message.role=="assistant") {
                                    HorizontalDivider(color=Color(0xFF263247),modifier=Modifier.padding(top=10.dp,bottom=4.dp))
                                    Row(modifier=Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.Start,verticalAlignment=Alignment.CenterVertically) {
                                        TextButton(onClick={
                                            val clipboard=context.getSystemService(ClipboardManager::class.java)
                                            clipboard?.setPrimaryClip(ClipData.newPlainText("ChatNova response",message.text))
                                            Toast.makeText(context,"تم نسخ الرد",Toast.LENGTH_SHORT).show()
                                        }) { Icon(Icons.Default.ContentCopy,null,Modifier.size(17.dp)); Spacer(Modifier.width(5.dp)); Text("نسخ",fontSize=12.sp) }
                                        TextButton(onClick={
                                            tts?.speak(message.text,TextToSpeech.QUEUE_FLUSH,null,"chatnova-reply")
                                        }) { Icon(Icons.Default.VolumeUp,null,Modifier.size(18.dp)); Spacer(Modifier.width(5.dp)); Text("استماع",fontSize=12.sp) }
                                        TextButton(onClick={
                                            val shareIntent=Intent(Intent.ACTION_SEND).apply { type="text/plain"; putExtra(Intent.EXTRA_TEXT,message.text) }
                                            context.startActivity(Intent.createChooser(shareIntent,"مشاركة رد ChatNova"))
                                        }) { Icon(Icons.Default.Share,null,Modifier.size(17.dp)); Spacer(Modifier.width(5.dp)); Text("مشاركة",fontSize=12.sp) }
                                    }
                                }
                            }
                        }
                    }
                }
                if(busy) item { Row(verticalAlignment=Alignment.CenterVertically) { CircularProgressIndicator(Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)); Text("ChatNova يفكر...",color=Color.LightGray) } }
                if(error.isNotBlank()) item { Text("⚠ $error",color=Color(0xFFFCA5A5)) }
            }
        }
    }
    if(settings) AlertDialog(
        onDismissRequest={settings=false},
        title={Text("إعدادات ChatNova")},
        text={ Column { Text("مزود الذكاء الاصطناعي"); listOf("auto" to "تلقائي","gemini" to "Gemini","groq" to "Groq").forEach { (key,label) -> Row(verticalAlignment=Alignment.CenterVertically) { RadioButton(selected=providerMode==key,onClick={providerMode=key}); Text(label) } }; Text("سجل المحادثة محفوظ محلياً على الجهاز.",fontSize=12.sp,color=Color.Gray) } },
        confirmButton={TextButton(onClick={save();settings=false}) { Text("حفظ") }},
        dismissButton={TextButton(onClick={settings=false}) { Text("إغلاق") }}
    )
}

@Composable
private fun ChatImage(data:String) {
    val bitmap= remember(data) {
        try {
            val bytes=Base64.decode(data.substringAfter("base64,"),Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes,0,bytes.size)?.asImageBitmap()
        } catch(_:Exception) { null }
    }
    if(bitmap!=null) Image(bitmap=bitmap,contentDescription="صورة المحادثة",modifier=Modifier.fillMaxWidth().heightIn(max=320.dp))
}
