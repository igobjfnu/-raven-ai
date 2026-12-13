package com.noorai.chatnova

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas as AndroidCanvas
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.RectF
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.ParcelFileDescriptor
import android.speech.RecognizerIntent
import android.speech.RecognitionListener
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.widget.Toast
import android.view.View
import android.graphics.pdf.PdfRenderer
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Image as ImageIcon
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.Photo
import androidx.compose.material.icons.filled.SaveAlt
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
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
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import kotlin.math.max

private const val CHAT_API = "https://raven-ai.yidk508.workers.dev/api/chat"
private val AppBg = Color(0xFFFFFFFF)
private val Panel = Color(0xFFF5F5F5)
private val Accent = Color(0xFF111111)
private val Cyan = Color(0xFF555555)

private data class Message(val role:String,val text:String,val image:String="",val generated:String="",val provider:String="")
private data class ChatThread(val id:String,val title:String,val messages:List<Message>,val updatedAt:Long)

private fun chatsToJson(chats:List<ChatThread>) = JSONArray().apply {
    chats.forEach { chat ->
        put(JSONObject().put("id",chat.id).put("title",chat.title).put("updatedAt",chat.updatedAt)
            .put("messages",JSONArray().apply { chat.messages.forEach { m ->
                put(JSONObject().put("role",m.role).put("content",m.text).put("image",m.image).put("generated",m.generated).put("provider",m.provider))
            } }))
    }
}.toString()

private fun chatsFromJson(raw:String):List<ChatThread> = try {
    val a=JSONArray(raw)
    (0 until a.length()).map { i ->
        val o=a.getJSONObject(i); val arr=o.optJSONArray("messages") ?: JSONArray()
        val msgs=(0 until arr.length()).map { j ->
            val m=arr.getJSONObject(j)
            Message(m.optString("role"),m.optString("content"),m.optString("image"),m.optString("generated"),m.optString("provider"))
        }
        ChatThread(o.optString("id",i.toString()),o.optString("title","محادثة جديدة"),msgs,o.optLong("updatedAt",0L))
    }
} catch (_:Exception) { emptyList() }

private fun compressImage(context:android.content.Context,uri:Uri):String {
    val original=context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) } ?: return ""
    val scale=minOf(1f,1400f/max(original.width,original.height).toFloat())
    val bitmap=if(scale<1f) Bitmap.createScaledBitmap(original,(original.width*scale).toInt().coerceAtLeast(1),(original.height*scale).toInt().coerceAtLeast(1),true) else original
    val out=ByteArrayOutputStream()
    bitmap.compress(Bitmap.CompressFormat.JPEG,82,out)
    if(bitmap!==original) bitmap.recycle()
    if(original!==bitmap) original.recycle()
    return "data:image/jpeg;base64,"+android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP)
}

private fun videoFrame(context:android.content.Context,uri:Uri):String {
    val retriever=MediaMetadataRetriever()
    return try {
        retriever.setDataSource(context,uri)
        val frame=retriever.getFrameAtTime(1_000_000,MediaMetadataRetriever.OPTION_CLOSEST_SYNC) ?: return ""
        val out=ByteArrayOutputStream()
        frame.compress(Bitmap.CompressFormat.JPEG,82,out)
        frame.recycle()
        "data:image/jpeg;base64,"+android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP)
    } finally { retriever.release() }
}

private fun pdfFirstPage(context:android.content.Context,uri:Uri):String {
    val descriptor=context.contentResolver.openFileDescriptor(uri,"r") ?: return ""
    descriptor.use { pfd ->
        PdfRenderer(pfd).use { renderer ->
            if(renderer.pageCount==0) return ""
            renderer.openPage(0).use { page ->
                val bitmap=Bitmap.createBitmap(page.width.coerceAtMost(1600),page.height.coerceAtMost(2200),Bitmap.Config.ARGB_8888)
                val canvas=AndroidCanvas(bitmap)
                canvas.drawColor(android.graphics.Color.WHITE)
                page.render(bitmap,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                val out=ByteArrayOutputStream()
                bitmap.compress(Bitmap.CompressFormat.JPEG,82,out)
                bitmap.recycle()
                return "data:image/jpeg;base64,"+android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP)
            }
        }
    }
}

class MainActivity:ComponentActivity() {
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor=android.graphics.Color.WHITE
        window.navigationBarColor=android.graphics.Color.WHITE
        window.decorView.systemUiVisibility=View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        setContent { ChatNovaApp() }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChatNovaApp() {
    val context=LocalContext.current
    val prefs=remember { context.getSharedPreferences("chatnova_native",0) }
    val scope=rememberCoroutineScope()
    val legacy=remember { historyFromLegacy(prefs.getString("history","[]") ?: "[]") }
    var chats by remember {
        mutableStateOf(chatsFromJson(prefs.getString("chats","[]") ?: "[]").ifEmpty {
            if(legacy.isNotEmpty()) listOf(ChatThread("legacy","المحادثة السابقة",legacy,System.currentTimeMillis()))
            else listOf(ChatThread(System.currentTimeMillis().toString(),"محادثة جديدة", emptyList(),System.currentTimeMillis()))
        })
    }
    var activeId by remember { mutableStateOf(chats.first().id) }
    val activeChat=chats.firstOrNull { it.id==activeId } ?: chats.first()
    val messages=activeChat.messages
    var text by remember { mutableStateOf("") }
    var providerMode by remember { mutableStateOf(prefs.getString("provider","auto") ?: "auto") }
    var settings by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    var imageData by remember { mutableStateOf("") }
    var attachmentLabel by remember { mutableStateOf("") }
    var attachmentNote by remember { mutableStateOf("") }
    var showAttach by remember { mutableStateOf(false) }
    var deepThinking by remember { mutableStateOf(false) }
    var professorMode by remember { mutableStateOf(false) }
    var voiceCall by remember { mutableStateOf(false) }
    var voiceStatus by remember { mutableStateOf("اضغط المايك وابدأ الكلام") }
    var drawerState=rememberDrawerState(DrawerValue.Closed)
    var tts by remember { mutableStateOf<TextToSpeech?>(null) }

    fun persist(next:List<ChatThread> = chats) {
        prefs.edit().putString("chats",chatsToJson(next)).putString("provider",providerMode).apply()
    }
    fun updateThread(id:String,newMessages:List<Message>) {
        chats=chats.map { old ->
            if(old.id==id) {
                val first=newMessages.firstOrNull { it.role=="user" }?.text?.take(34)?.replace("\n"," ") ?: "محادثة جديدة"
                old.copy(title=if(old.messages.isEmpty() && newMessages.isNotEmpty()) first else old.title,messages=newMessages,updatedAt=System.currentTimeMillis())
            } else old
        }.sortedByDescending { it.updatedAt }
        persist()
    }
    fun newChat() {
        val thread=ChatThread(System.currentTimeMillis().toString(),"محادثة جديدة", emptyList(),System.currentTimeMillis())
        chats=listOf(thread)+chats
        activeId=thread.id
        text=""; error=""; imageData=""; attachmentLabel=""; attachmentNote=""
        persist()
    }

    DisposableEffect(Unit) {
        tts=TextToSpeech(context) { status -> if(status==TextToSpeech.SUCCESS) tts?.language=Locale("ar","IQ") }
        onDispose { tts?.stop(); tts?.shutdown(); tts=null }
    }

    val imagePicker=rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri:Uri? ->
        if(uri!=null) scope.launch {
            imageData=withContext(Dispatchers.IO) { compressImage(context,uri) }
            attachmentLabel="صورة مرفقة"
            attachmentNote="الصورة جاهزة للتحليل"
        }
    }
    val videoPicker=rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri:Uri? ->
        if(uri!=null) scope.launch {
            val result=withContext(Dispatchers.IO) { runCatching { videoFrame(context,uri) }.getOrDefault("") }
            if(result.isNotBlank()) {
                imageData=result; attachmentLabel="فيديو مرفق"; attachmentNote="سيحلّل ChatNova لقطة من الفيديو، مو كل إطاراته."
                if(text.isBlank()) text="حلّل هذا الفيديو اعتماداً على اللقطة المرفقة، واذكر حدود التحليل."
            } else error="تعذر استخراج لقطة من الفيديو."
        }
    }
    val filePicker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri:Uri? ->
        if(uri!=null) scope.launch {
            val mime=context.contentResolver.getType(uri) ?: ""
            if(mime=="application/pdf") {
                val result=withContext(Dispatchers.IO) { runCatching { pdfFirstPage(context,uri) }.getOrDefault("") }
                if(result.isNotBlank()) {
                    imageData=result; attachmentLabel="ملف PDF"; attachmentNote="تم إرفاق صورة الصفحة الأولى من PDF للتحليل."
                    if(text.isBlank()) text="اقرأ الصفحة المرفقة واستخرج أهم المعلومات."
                } else error="تعذر فتح ملف PDF."
            } else {
                val result=withContext(Dispatchers.IO) {
                    runCatching { context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText().take(18000) } ?: "" }.getOrDefault("")
                }
                if(result.isNotBlank()) { attachmentNote=result; attachmentLabel="ملف نصي مرفق"; if(text.isBlank()) text="حلّل محتوى الملف المرفق." }
                else error="نوع الملف غير مدعوم حالياً. استخدم TXT أو CSV أو JSON أو PDF."
            }
        }
    }
    var voiceListening by remember { mutableStateOf(false) }
    val speechRecognizer=remember {
        if(SpeechRecognizer.isRecognitionAvailable(context)) SpeechRecognizer.createSpeechRecognizer(context) else null
    }
    val speechIntent=remember(context) {
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE,"ar-IQ")
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS,false)
    }
    val micPermission=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if(granted) {
            voiceCall=true;voiceStatus="أسمعك..."
            runCatching { speechRecognizer?.startListening(speechIntent) }
                .onFailure { voiceStatus="تعذر تشغيل المايك على هذا الجهاز." }
        } else voiceStatus="لازم تسمح باستخدام المايك حتى تبدأ المحادثة الصوتية."
    }
    DisposableEffect(speechRecognizer) {
        speechRecognizer?.setRecognitionListener(object:RecognitionListener {
            override fun onReadyForSpeech(params:Bundle?) { voiceListening=true;voiceStatus="أسمعك... احچي هسه" }
            override fun onBeginningOfSpeech() { voiceStatus="دا أسمع كلامك..." }
            override fun onRmsChanged(rmsdB:Float) {}
            override fun onBufferReceived(buffer:ByteArray?) {}
            override fun onEndOfSpeech() { voiceListening=false;voiceStatus="جاري فهم كلامك..." }
            override fun onError(error:Int) {
                voiceListening=false
                if(voiceCall) voiceStatus="ما التقطت كلام واضح. اضغط المايك للمحاولة مرة ثانية."
            }
            override fun onResults(results:Bundle?) {
                voiceListening=false
                val words=results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull().orEmpty()
                if(words.isNotBlank() && voiceCall) {
                    voiceStatus="ChatNova يجهّز الرد..."
                    scope.launch {
                        sendChatMessage(words,activeId,chats,providerMode,deepThinking,professorMode,"","",{busy=it},{error=it},{id,list->updateThread(id,list)},{reply->
                            voiceStatus="ChatNova يرد عليك بصوت..."
                            tts?.speak(reply,TextToSpeech.QUEUE_FLUSH,null,"chatnova-live-reply")
                        })
                    }
                } else if(voiceCall) voiceStatus="ما التقطت كلام واضح. جرّب مرة ثانية."
            }
            override fun onPartialResults(partialResults:Bundle?) {}
            override fun onEvent(eventType:Int,params:Bundle?) {}
        })
        onDispose { runCatching { speechRecognizer?.cancel();speechRecognizer?.destroy() } }
    }
    DisposableEffect(tts) {
        tts?.setOnUtteranceProgressListener(object:UtteranceProgressListener() {
            override fun onStart(utteranceId:String?) {}
            override fun onError(utteranceId:String?) {}
            override fun onDone(utteranceId:String?) {
                if(utteranceId=="chatnova-live-reply") Handler(Looper.getMainLooper()).post {
                    if(voiceCall) {
                        voiceStatus="أسمعك... تگدر تكمل"
                        runCatching { speechRecognizer?.startListening(speechIntent) }
                    }
                }
            }
        })
        onDispose { tts?.setOnUtteranceProgressListener(null) }
    }
    val saveTextLauncher=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/plain")) { uri:Uri? ->
        if(uri!=null) {
            val value=prefs.getString("pending_export","") ?: ""
            runCatching { context.contentResolver.openOutputStream(uri)?.use { it.write(value.toByteArray(Charsets.UTF_8)) } }
                .onSuccess { Toast.makeText(context,"تم حفظ الملف",Toast.LENGTH_SHORT).show() }
                .onFailure { Toast.makeText(context,"تعذر حفظ الملف",Toast.LENGTH_SHORT).show() }
        }
    }

    fun startVoiceTurn() {
        voiceCall=true
        if(speechRecognizer==null) { voiceStatus="خدمة التعرّف الصوتي غير متاحة على هذا الجهاز."; return }
        if(context.checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED) {
            micPermission.launch(Manifest.permission.RECORD_AUDIO)
        } else {
            voiceStatus="أسمعك..."
            runCatching { speechRecognizer.startListening(speechIntent) }
                .onFailure { voiceStatus="تعذر تشغيل المايك. حاول مرة ثانية." }
        }
    }

    MaterialTheme(colorScheme=lightColorScheme(primary=Accent,background=AppBg,surface=Panel,onSurface=Color.Black)) {
        ModalNavigationDrawer(
            drawerState=drawerState,
            drawerContent={
                ModalDrawerSheet(drawerContainerColor=Color(0xFFFFFFFF),drawerContentColor=Color.Black) {
                    Column(Modifier.fillMaxWidth().padding(18.dp)) {
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            ChatNovaMark(42.dp)
                            Spacer(Modifier.width(12.dp))
                            Column { Text("ChatNova",fontWeight=FontWeight.Bold,fontSize=20.sp); Text("NOORAI",fontSize=10.sp,color=Cyan) }
                        }
                        Spacer(Modifier.height(20.dp))
                        NavigationDrawerItem(
                            label={ Text("محادثة جديدة") },selected=false,
                            icon={ Icon(Icons.Default.Add,null) },
                            onClick={ newChat(); scope.launch { drawerState.close() } },
                            colors=NavigationDrawerItemDefaults.colors(unselectedContainerColor=Color(0xFFF0F0F0),unselectedTextColor=Color.Black,unselectedIconColor=Cyan)
                        )
                        NavigationDrawerItem(
                            label={ Text("الحساب") },selected=false,icon={ Icon(Icons.Default.History,null) },
                            onClick={ Toast.makeText(context,"الحساب المحلي على هذا الجهاز",Toast.LENGTH_SHORT).show() },
                            colors=NavigationDrawerItemDefaults.colors(unselectedTextColor=Color.Black,unselectedIconColor=Color(0xFF555555))
                        )
                        HorizontalDivider(color=Color(0xFFE2E2E2),modifier=Modifier.padding(vertical=10.dp))
                        Text("المحادثات السابقة",modifier=Modifier.padding(horizontal=14.dp,vertical=6.dp),color=Color(0xFF777777),fontSize=12.sp)
                    }
                    LazyColumn(Modifier.weight(1f).fillMaxWidth()) {
                        items(chats,key={it.id}) { chat ->
                            NavigationDrawerItem(
                                label={ Text(chat.title, maxLines=1) },
                                selected=chat.id==activeId,
                                icon={ Icon(Icons.Default.History,null) },
                                onClick={ activeId=chat.id; error=""; scope.launch { drawerState.close() } },
                                colors=NavigationDrawerItemDefaults.colors(
                                    selectedContainerColor=Color(0xFFEAEAEA),selectedTextColor=Color.Black,selectedIconColor=Cyan,
                                    unselectedTextColor=Color(0xFF333333),unselectedIconColor=Color(0xFF777777)
                                ),
                                modifier=Modifier.padding(horizontal=8.dp)
                            )
                        }
                    }
                    HorizontalDivider(color=Color(0xFFE2E2E2))
                    NavigationDrawerItem(
                        label={ Text("الإعدادات") },selected=false,icon={ Icon(Icons.Default.Settings,null) },
                        onClick={ settings=true; scope.launch { drawerState.close() } },
                        colors=NavigationDrawerItemDefaults.colors(unselectedTextColor=Color.Black,unselectedIconColor=Color(0xFF555555))
                    )
                    Text("ChatNova · Noorai",modifier=Modifier.padding(18.dp),color=Color(0xFF777777),fontSize=11.sp)
                }
            }
        ) {
            Scaffold(
                topBar={
                    TopAppBar(
                        title={
                            Column {
                                Text("ChatNova",fontWeight=FontWeight.Bold)
                                Text(if(professorMode) "وضع الدكتور الجامعي" else if(deepThinking) "التفكير الدقيق مفعّل" else "NOORAI",fontSize=10.sp,color=Cyan)
                            }
                        },
                        navigationIcon={ IconButton(onClick={scope.launch { drawerState.open() }}) { Icon(Icons.Default.Menu,"القائمة",tint=Color.Black) } },
                        actions={
                            IconButton(onClick={ { newChat() } }) { Icon(Icons.Default.Add,"محادثة جديدة",tint=Color.Black) }
                            IconButton(onClick={voiceCall=true;voiceStatus="اضغط المايك وابدأ الكلام"}) { Icon(Icons.Default.Call,"محادثة صوتية",tint=Cyan) }
                        },
                        colors=TopAppBarDefaults.topAppBarColors(containerColor=AppBg,titleContentColor=Color.Black)
                    )
                },
                bottomBar={
                    Column(Modifier.fillMaxWidth().background(Color(0xFFFFFFFF)).padding(horizontal=10.dp,vertical=8.dp)) {
                        if(attachmentLabel.isNotBlank()) {
                            Row(verticalAlignment=Alignment.CenterVertically,modifier=Modifier.fillMaxWidth().padding(bottom=6.dp)) {
                                Icon(Icons.Default.AttachFile,null,tint=Cyan,modifier=Modifier.size(16.dp))
                                Text(attachmentLabel+" · "+attachmentNote,modifier=Modifier.weight(1f),fontSize=11.sp,color=Cyan,maxLines=2)
                                IconButton(onClick={imageData="";attachmentLabel="";attachmentNote=""},modifier=Modifier.size(28.dp)) { Icon(Icons.Default.Close,"إزالة المرفق",tint=Color(0xFF777777)) }
                            }
                        }
                        if(deepThinking || professorMode) {
                            Row(horizontalArrangement=Arrangement.spacedBy(6.dp),modifier=Modifier.padding(bottom=6.dp)) {
                                if(deepThinking) AssistChip(onClick={deepThinking=false},label={Text("التفكير الدقيق ×")},leadingIcon={Icon(Icons.Default.Psychology,null)})
                                if(professorMode) AssistChip(onClick={professorMode=false},label={Text("الدكتور الجامعي ×")},leadingIcon={Icon(Icons.Default.School,null)})
                            }
                        }
                        Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(3.dp)) {
                            IconButton(onClick={showAttach=true}) { Icon(Icons.Default.Add,"إرفاق أو أدوات",tint=Color.Black) }
                            BasicTextField(
                                value=text,onValueChange={text=it},
                                modifier=Modifier.weight(1f).background(Color(0xFFF1F1F1),RoundedCornerShape(24.dp)).padding(horizontal=15.dp,vertical=13.dp),
                                textStyle=androidx.compose.ui.text.TextStyle(color=Color.Black,fontSize=15.sp,textDirection=TextDirection.ContentOrRtl),
                                decorationBox={ inner -> if(text.isEmpty()) Text("اكتب رسالتك إلى ChatNova...",color=Color(0xFF777777),fontSize=14.sp); inner() }
                            )
                            IconButton(onClick={ { startVoiceTurn() } }) { Icon(Icons.Default.Mic,"تحدث",tint=Cyan) }
                            IconButton(enabled=!busy,onClick={scope.launch { sendChatMessage(text,activeId,chats,providerMode,deepThinking,professorMode,imageData,attachmentNote,{busy=it},{error=it},{id,list->updateThread(id,list)},{}) ; text="";imageData="";attachmentLabel="";attachmentNote="" }}) {
                                if(busy) CircularProgressIndicator(Modifier.size(20.dp),strokeWidth=2.dp) else Icon(Icons.Default.ArrowUpward,"إرسال",tint=Color.Black)
                            }
                        }
                    }
                },
                containerColor=AppBg
            ) { padding ->
                LazyColumn(
                    Modifier.fillMaxSize().padding(padding).padding(horizontal=9.dp),
                    verticalArrangement=Arrangement.spacedBy(12.dp),
                    contentPadding=PaddingValues(vertical=14.dp)
                ) {
                    if(messages.isEmpty()) item {
                        Column(Modifier.fillMaxWidth().padding(top=38.dp),horizontalAlignment=Alignment.CenterHorizontally) {
                            ChatNovaMark(76.dp)
                            Spacer(Modifier.height(18.dp))
                            Text("هلا بيك في ChatNova",fontSize=22.sp,fontWeight=FontWeight.Bold,color=Color.Black)
                            Text("شنو نشتغل اليوم؟",fontSize=14.sp,color=Color(0xFF777777),modifier=Modifier.padding(top=6.dp))
                            Row(horizontalArrangement=Arrangement.spacedBy(8.dp),modifier=Modifier.padding(top=20.dp)) {
                                SuggestionChip(onClick={text="اشرحلي هذا الموضوع باختصار"},label={Text("شرح مختصر")})
                                SuggestionChip(onClick={professorMode=true;text="اشرحلي كأستاذ جامعي"},label={Text("تعليم")})
                            }
                        }
                    }
                    itemsIndexed(messages) { _,message ->
                        Column(Modifier.fillMaxWidth(),horizontalAlignment=if(message.role=="user") Alignment.End else Alignment.Start) {
                            Surface(
                                modifier=if(message.role=="assistant") Modifier.fillMaxWidth() else Modifier.wrapContentWidth(),
                                color=if(message.role=="user") Color(0xFFE8E8E8) else Panel,
                                shape=RoundedCornerShape(18.dp)
                            ) {
                                Column((if(message.role=="assistant") Modifier.fillMaxWidth() else Modifier.wrapContentWidth()).padding(horizontal=14.dp,vertical=12.dp)) {
                                    Text(message.text,modifier=Modifier.fillMaxWidth(),color=Color.Black,fontSize=16.sp,lineHeight=25.sp,textAlign=TextAlign.Start,style=androidx.compose.ui.text.TextStyle(textDirection=TextDirection.ContentOrRtl))
                                    if(message.image.isNotBlank()) ChatImage(message.image)
                                    if(message.generated.isNotBlank()) ChatImage(message.generated)
                                    if(message.provider.isNotBlank()) Text(message.provider,color=Cyan,fontSize=11.sp,modifier=Modifier.padding(top=8.dp))
                                    if(message.role=="assistant") {
                                        HorizontalDivider(color=Color(0xFFE0E0E0),modifier=Modifier.padding(top=10.dp,bottom=4.dp))
                                        Row(modifier=Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.Start,verticalAlignment=Alignment.CenterVertically) {
                                            TextButton(onClick={
                                                val clipboard=context.getSystemService(ClipboardManager::class.java)
                                                clipboard?.setPrimaryClip(ClipData.newPlainText("ChatNova response",message.text))
                                                Toast.makeText(context,"تم نسخ الرد",Toast.LENGTH_SHORT).show()
                                            }) { Icon(Icons.Default.ContentCopy,null,Modifier.size(17.dp)); Spacer(Modifier.width(4.dp)); Text("نسخ",fontSize=12.sp) }
                                            TextButton(onClick={ tts?.speak(message.text,TextToSpeech.QUEUE_FLUSH,null,"chatnova-reply") }) {
                                                Icon(Icons.Default.VolumeUp,null,Modifier.size(17.dp)); Spacer(Modifier.width(4.dp)); Text("استماع",fontSize=12.sp)
                                            }
                                            TextButton(onClick={
                                                val share=Intent(Intent.ACTION_SEND).apply { type="text/plain"; putExtra(Intent.EXTRA_TEXT,message.text) }
                                                context.startActivity(Intent.createChooser(share,"مشاركة رد ChatNova"))
                                            }) { Icon(Icons.Default.Share,null,Modifier.size(17.dp)); Spacer(Modifier.width(4.dp)); Text("مشاركة",fontSize=12.sp) }
                                            TextButton(onClick={
                                                prefs.edit().putString("pending_export",message.text).apply()
                                                saveTextLauncher.launch("ChatNova-Reply.txt")
                                            }) { Icon(Icons.Default.SaveAlt,null,Modifier.size(17.dp)); Spacer(Modifier.width(4.dp)); Text("TXT",fontSize=12.sp) }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if(busy) item { Row(verticalAlignment=Alignment.CenterVertically) { CircularProgressIndicator(Modifier.size(18.dp),strokeWidth=2.dp); Spacer(Modifier.width(8.dp)); Text("ChatNova يفكر...",color=Color(0xFF555555)) } }
                    if(error.isNotBlank()) item { Text("⚠ "+error,color=Color(0xFFFCA5A5),modifier=Modifier.fillMaxWidth()) }
                }
            }
        }
    }

    if(showAttach) ModalBottomSheet(onDismissRequest={showAttach=false},containerColor=Color(0xFFFFFFFF),contentColor=Color.Black) {
        Column(Modifier.fillMaxWidth().padding(horizontal=18.dp).padding(bottom=24.dp)) {
            Text("إضافة إلى المحادثة",fontSize=18.sp,fontWeight=FontWeight.Bold)
            Spacer(Modifier.height(14.dp))
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)) {
                AttachTile("الصور",Icons.Default.ImageIcon,Modifier.weight(1f)) { showAttach=false;imagePicker.launch("image/*") }
                AttachTile("الفيديو",Icons.Default.VideoLibrary,Modifier.weight(1f)) { showAttach=false;videoPicker.launch("video/*") }
                AttachTile("الملفات",Icons.Default.Description,Modifier.weight(1f)) { showAttach=false;filePicker.launch(arrayOf("text/*","application/json","application/pdf","text/csv")) }
            }
            HorizontalDivider(color=Color(0xFFE0E0E0),modifier=Modifier.padding(vertical=14.dp))
            Row(verticalAlignment=Alignment.CenterVertically,modifier=Modifier.fillMaxWidth().clickable { deepThinking=!deepThinking }.padding(vertical=8.dp)) {
                Icon(Icons.Default.Psychology,null,tint=Cyan)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) { Text("التفكير الدقيق",fontWeight=FontWeight.SemiBold); Text("تحليل أدق وإجابة مرتبة بدون عرض التفكير الداخلي",fontSize=11.sp,color=Color(0xFF777777)) }
                Switch(checked=deepThinking,onCheckedChange={deepThinking=it})
            }
            Row(verticalAlignment=Alignment.CenterVertically,modifier=Modifier.fillMaxWidth().clickable { professorMode=!professorMode }.padding(vertical=8.dp)) {
                Icon(Icons.Default.School,null,tint=Cyan)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) { Text("الدكتور الجامعي",fontWeight=FontWeight.SemiBold); Text("شرح أكاديمي واضح مع أمثلة ومصطلحات",fontSize=11.sp,color=Color(0xFF777777)) }
                Switch(checked=professorMode,onCheckedChange={professorMode=it})
            }
            Row(verticalAlignment=Alignment.CenterVertically,modifier=Modifier.fillMaxWidth().clickable { showAttach=false;voiceCall=true;voiceStatus="اضغط المايك وابدأ الكلام" }.padding(vertical=8.dp)) {
                Icon(Icons.Default.Call,null,tint=Cyan)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) { Text("محادثة صوتية",fontWeight=FontWeight.SemiBold); Text("تحدث واستمع إلى رد ChatNova",fontSize=11.sp,color=Color(0xFF777777)) }
                Icon(Icons.Default.MoreHoriz,null,tint=Color(0xFF777777))
            }
        }
    }

    if(voiceCall) AlertDialog(
        onDismissRequest={voiceCall=false;tts?.stop()},
        containerColor=Color(0xFFFFFFFF),
        title={ Row(verticalAlignment=Alignment.CenterVertically) { ChatNovaMark(34.dp); Spacer(Modifier.width(10.dp)); Text("محادثة صوتية") } },
        text={
            Column(Modifier.fillMaxWidth(),horizontalAlignment=Alignment.CenterHorizontally) {
                Spacer(Modifier.height(12.dp))
                Surface(shape=CircleShape,color=Color(0xFFF0F0F0),modifier=Modifier.size(104.dp)) {
                    Box(contentAlignment=Alignment.Center) { ChatNovaMark(58.dp) }
                }
                Spacer(Modifier.height(18.dp))
                Text(voiceStatus,color=Cyan,textAlign=TextAlign.Center)
                Text("احچي بشكل طبيعي، وChatNova يسمعك ويرد بصوت، وبعدها يرجع يستمع إلك.",fontSize=12.sp,color=Color(0xFF777777),textAlign=TextAlign.Center,modifier=Modifier.padding(top=8.dp))
            }
        },
        confirmButton={ TextButton(onClick={ if(voiceListening) { speechRecognizer?.stopListening();voiceListening=false } else startVoiceTurn() }) { Icon(Icons.Default.Mic,null); Spacer(Modifier.width(5.dp)); Text(if(voiceListening) "إيقاف الاستماع" else "ابدأ الكلام") } },
        dismissButton={ TextButton(onClick={voiceCall=false;voiceListening=false;speechRecognizer?.cancel();tts?.stop()}) { Text("إنهاء المكالمة") } }
    )

    if(settings) AlertDialog(
        onDismissRequest={settings=false},
        title={Text("إعدادات ChatNova")},
        text={
            Column {
                Text("مزود الذكاء الاصطناعي")
                listOf("auto" to "تلقائي","gemini" to "Gemini","groq" to "Groq").forEach { (key,label) ->
                    Row(verticalAlignment=Alignment.CenterVertically) { RadioButton(selected=providerMode==key,onClick={providerMode=key}); Text(label) }
                }
                Text("المحادثات محفوظة محلياً على هذا الجهاز.",fontSize=12.sp,color=Color(0xFF777777))
            }
        },
        confirmButton={TextButton(onClick={persist();settings=false}) { Text("حفظ") }},
        dismissButton={TextButton(onClick={settings=false}) { Text("إغلاق") }}
    )
}

@Composable
private fun AttachTile(label:String,icon:androidx.compose.ui.graphics.vector.ImageVector,modifier:Modifier=Modifier,onClick:()->Unit) {
    Surface(modifier=modifier.clickable(onClick=onClick),shape=RoundedCornerShape(16.dp),color=Color(0xFFF0F0F0)) {
        Column(Modifier.padding(vertical=16.dp),horizontalAlignment=Alignment.CenterHorizontally) {
            Icon(icon,null,tint=Cyan,modifier=Modifier.size(28.dp))
            Spacer(Modifier.height(7.dp))
            Text(label,fontSize=12.sp)
        }
    }
}

@Composable
private fun ChatNovaMark(size:androidx.compose.ui.unit.Dp) {
    Canvas(Modifier.size(size)) {
        val center=Offset(this.size.width/2,this.size.height/2)
        val radius=this.size.minDimension*0.43f
        val paint=androidx.compose.ui.graphics.drawscope.Stroke(width=this.size.minDimension*0.075f,cap=StrokeCap.Round)
        for(i in 0 until 8) {
            val angle=(i* Math.PI/4.0)-Math.PI/2.0
            val start=Offset(center.x+ kotlin.math.cos(angle).toFloat()*this.size.minDimension*0.09f,center.y+ kotlin.math.sin(angle).toFloat()*this.size.minDimension*0.09f)
            val end=Offset(center.x+ kotlin.math.cos(angle).toFloat()*radius,center.y+ kotlin.math.sin(angle).toFloat()*radius)
            drawLine(Color.Black,start,end,strokeWidth=paint.width,cap=StrokeCap.Round)
        }
        drawCircle(Color.Black,radius=this.size.minDimension*0.085f,center=center)
    }
}

@Composable
private fun ChatImage(data:String) {
    val bitmap=remember(data) {
        try {
            val bytes=android.util.Base64.decode(data.substringAfter("base64,"),android.util.Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes,0,bytes.size)?.asImageBitmap()
        } catch(_:Exception) { null }
    }
    if(bitmap!=null) Image(bitmap=bitmap,contentDescription="صورة المحادثة",modifier=Modifier.fillMaxWidth().heightIn(max=320.dp))
}

private fun historyFromLegacy(raw:String):List<Message> = try {
    val a=JSONArray(raw)
    (0 until a.length()).map { i ->
        val o=a.getJSONObject(i)
        Message(o.optString("role"),o.optString("content"),o.optString("image"),o.optString("generated"),o.optString("provider"))
    }
} catch(_:Exception) { emptyList() }

private suspend fun sendChatMessage(
    promptInput:String,
    chatId:String,
    allChats:List<ChatThread>,
    providerMode:String,
    deepThinking:Boolean,
    professorMode:Boolean,
    imageData:String,
    attachmentNote:String,
    setBusy:(Boolean)->Unit,
    setError:(String)->Unit,
    updateThread:(String,List<Message>)->Unit,
    onReply:(String)->Unit
) {
    val prompt=promptInput.trim()
    if((prompt.isEmpty() && imageData.isEmpty()) || allChats.firstOrNull { it.id==chatId }==null) return
    setBusy(true);setError("")
    val original=allChats.first { it.id==chatId }.messages
    val userText=(prompt.ifEmpty { "حلّل المرفق" })+(if(attachmentNote.isNotBlank() && imageData.isBlank()) "\n\nمحتوى الملف:\n"+attachmentNote else "")
    val newMessages=original+Message("user",userText,image=imageData)
    updateThread(chatId,newMessages)
    val systemParts=mutableListOf("أنت ChatNova مساعد عربي. أجب عن السؤال مباشرة وباختصار مناسب، ولا تشرح كل شيء من نفسك. استخدم عناوين ونقاط عند الحاجة وإيموجي باعتدال. إذا طلب المستخدم تفصيلاً فتوسع.")
    if(deepThinking) systemParts.add("تحقق من صحة الإجابة وحلّل المسألة بعناية قبل الرد، لكن لا تعرض سلسلة التفكير الداخلية. اعرض النتيجة والخطوات المختصرة القابلة للتحقق فقط.")
    if(professorMode) systemParts.add("تصرف كأستاذ جامعي: عرّف المفاهيم بدقة، اشرح بشكل منظم، استخدم مثالاً تعليمياً مناسباً، ونبّه إلى الأخطاء الشائعة. لا تطل إذا كان السؤال بسيطاً.")
    try {
        val result=withContext(Dispatchers.IO) {
            val connection=URL(CHAT_API).openConnection() as HttpURLConnection
            connection.requestMethod="POST";connection.connectTimeout=20000;connection.readTimeout=90000;connection.doOutput=true
            connection.setRequestProperty("Content-Type","application/json; charset=utf-8")
            val apiMessages=JSONArray()
            apiMessages.put(JSONObject().put("role","system").put("content",systemParts.joinToString("\n")))
            newMessages.takeLast(22).forEach { apiMessages.put(JSONObject().put("role",it.role).put("content",it.text)) }
            val payload=JSONObject().put("providerMode",providerMode).put("messages",apiMessages).put("imageData",imageData)
            connection.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            val status=connection.responseCode
            val stream=if(status in 200..299) connection.inputStream else connection.errorStream
            val raw=stream.bufferedReader().use { it.readText() };connection.disconnect()
            val json=JSONObject(raw)
            if(status !in 200..299) throw IllegalStateException(json.optString("error","تعذر الاتصال بالخدمة ("+status+")"))
            json
        }
        val reply=result.optString("reply","لم يصل رد صالح.")
        updateThread(chatId,newMessages+Message("assistant",reply,generated=result.optString("generatedImage",""),provider=result.optString("provider","ChatNova")))
        onReply(reply)
    } catch(e:Exception) {
        setError(e.message ?: "حدث خطأ غير متوقع.")
    } finally { setBusy(false) }
}