import {spawn} from 'node:child_process';
import {VOICE_LINES,type VoiceClip} from '../../packages/audio-engine/catalog.ts';

export type VoiceResult={audio:Buffer;provider:'cosyvoice'|'windows-local'};
const MAX=2*1024*1024;
function checkWav(b:Buffer){
  if(b.length<44||b.length>MAX||b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WAVE')throw new Error('Invalid local WAV');
  return b;
}
const PS=String.raw`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
  $voices = @($s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -like 'zh-*' })
  if ($voices.Count -eq 0) { throw 'No installed Chinese SAPI voice' }
  $voice = $voices | Where-Object { $_.VoiceInfo.Culture.Name -eq 'zh-CN' -and $_.VoiceInfo.Gender -eq 'Female' } | Select-Object -First 1
  if (-not $voice) { $voice = $voices | Where-Object {$_.VoiceInfo.Culture.Name -eq 'zh-CN'} | Select-Object -First 1 }
  if (-not $voice) { throw 'No installed Mandarin zh-CN SAPI voice' }
  $s.SelectVoice($voice.VoiceInfo.Name)
  $s.Rate=0
  $m = New-Object System.IO.MemoryStream
  $s.SetOutputToWaveStream($m)
  $s.Speak($env:PET_RUN_TTS_TEXT)
  $s.SetOutputToNull()
  $b=$m.ToArray()
  $out=[Console]::OpenStandardOutput()
  $out.Write($b,0,$b.Length)
  $out.Flush()
  $m.Dispose()
} finally {$s.Dispose()}
`;
function windowsVoice(text:string):Promise<Buffer>{
  return new Promise((resolve,reject)=>{
    if(process.platform!=='win32')return reject(new Error('Windows local voice unavailable'));
    const command=Buffer.from(PS,'utf16le').toString('base64');
    const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',command],{
      windowsHide:true,shell:false,env:{...process.env,PET_RUN_TTS_TEXT:text},stdio:['ignore','pipe','pipe']
    });
    const chunks:Buffer[]=[];let n=0;
    const timer=setTimeout(()=>{child.kill();reject(new Error('Windows TTS timeout'));},8000);
    child.stdout.on('data',(b:Buffer)=>{n+=b.length;if(n>MAX){child.kill();reject(new Error('WAV too large'));}else chunks.push(b);});
    child.stderr.resume();child.on('error',e=>{clearTimeout(timer);reject(e);});
    child.on('close',code=>{clearTimeout(timer);if(code!==0)return reject(new Error('No available local Mandarin voice'));try{resolve(checkWav(Buffer.concat(chunks)));}catch(e){reject(e);}});
  });
}
// Only the single fixed loopback service is allowed. No redirects or cloud fallback.
export class LocalVoiceProvider {
  private cache=new Map<VoiceClip,VoiceResult>();
  private pending=new Map<VoiceClip,Promise<VoiceResult>>();
  private active=0;
  private readonly port:number;private readonly useCosyVoice:boolean;private readonly fallback:(text:string)=>Promise<Buffer>;
  constructor(port=Number(process.env.TTS_LOCAL_PORT||50000),useCosyVoice=process.env.TTS_COSYVOICE_ENABLED==='1',fallback=windowsVoice){
    this.port=port;this.useCosyVoice=useCosyVoice;this.fallback=fallback;
    if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid local TTS port');
  }
  status(){return {cosyVoiceEnabled:this.useCosyVoice,windowsFallback:process.platform==='win32',cached:this.cache.size,active:this.active};}
  get(clip:VoiceClip):Promise<VoiceResult>{
    const hit=this.cache.get(clip);if(hit)return Promise.resolve(hit);
    const p=this.pending.get(clip);if(p)return p;
    // A single synthesis; no unbounded work backlog. The client may skip.
    if(this.active)return Promise.reject(new Error('Local voice is busy'));
    this.active++;
    const task=this.synthesize(VOICE_LINES[clip]).then(r=>{this.cache.set(clip,r);return r;}).finally(()=>{this.active--;this.pending.delete(clip);});
    this.pending.set(clip,task);return task;
  }
  private async synthesize(text:string):Promise<VoiceResult>{
    if(this.useCosyVoice){
      try{
        const r=await fetch('http://127.0.0.1:'+this.port+'/synthesize',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text}),redirect:'error',signal:AbortSignal.timeout(6000)});
        if(!r.ok||!r.headers.get('Content-Type')?.startsWith('audio/wav')||Number(r.headers.get('Content-Length')||0)>MAX)throw new Error('Local TTS unavailable');
        const reader=r.body!.getReader();const chunks:Buffer[]=[];let n=0;
        try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>MAX)throw new Error('WAV too large');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
        return {audio:checkWav(Buffer.concat(chunks)),provider:'cosyvoice'};
      }catch{/* explicit offline fallback */}
    }
    return {audio:checkWav(await this.fallback(text)),provider:'windows-local'};
  }
}
