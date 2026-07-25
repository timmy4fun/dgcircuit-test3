"use strict";
const canvas=document.getElementById("game"),ctx=canvas.getContext("2d"),$=id=>document.getElementById(id);
let W=0,H=0,DPR=Math.min(devicePixelRatio||1,2),mode="menu",running=false,paused=false,last=0,startTime=0,pausedTotal=0,pauseStarted=0;
let sound=localStorage.dgCircuitSound!=="off",engineSoundEnabled=localStorage.dgCircuitEngine!=="off";
let audioCtx=null,engineOsc=null,engineGain=null,engineFilter=null;
const keys={left:false,right:false,gas:false,brake:false},TOTAL_LAPS=3,ROAD_WIDTH=132;
const car={x:0,y:0,angle:0,speed:0,w:18,h:34,color:localStorage.dgCarColor||"#1677ff"};
let selectedCar=localStorage.dgCarType||"sport";
let selectedTrack=localStorage.dgSelectedTrack||"dorpsring";
let track=[],editorPoints=[],customTrack=false,trackScale=1,checkpoints=[],nextCheckpoint=0,lap=1,lapArmed=false,startSide=1,skid=[],opponents=[],withOpponents=true,lastRaceKind="standard";
let best=+(localStorage.dgCircuitBest||0);
const BUILTIN_TRACKS={
 dorpsring:{
  name:"Dorpsring",
  description:"Een afwisselend circuit met lange bochten en een technisch middendeel.",
  points:[[236,180],[420,105],[700,105],[930,165],[1050,285],[1065,420],[970,555],[770,615],[590,550],[420,625],[205,570],[105,430],[120,285]]
 },
 slingerbaan:{
  name:"Slingerbaan",
  description:"Veel korte bochten en snelle richtingswisselingen.",
  points:[[165,165],[370,90],[580,155],[760,85],[1010,145],[1090,285],[960,385],[1080,525],[850,620],[650,525],[475,625],[240,565],[105,420],[225,315]]
 },
 snelleovaal:{
  name:"Snelle ovaal",
  description:"Een snelle baan met brede bochten en hoge topsnelheden.",
  points:[[220,150],[450,85],[800,85],[1045,165],[1120,350],[1045,535],[800,615],[450,615],[220,550],[120,350]]
 },
 bergpas:{
  name:"Bergpas",
  description:"Een uitdagende baan met haarspeldbochten en smalle secties.",
  points:[[180,145],[420,95],[635,170],[845,100],[1065,180],[1005,325],[845,395],[1045,520],[800,620],[610,505],[430,620],[220,550],[105,390],[275,305]]
 }
};
const CAR_TYPES={
 sport:{name:"Sport",width:18,length:34,maxSpeed:255,accel:150,turn:2.45},
 classic:{name:"Klassiek",width:20,length:36,maxSpeed:230,accel:135,turn:2.25},
 rally:{name:"Rally",width:21,length:35,maxSpeed:245,accel:160,turn:2.65},
 formula:{name:"Formule",width:15,length:39,maxSpeed:275,accel:175,turn:2.8}
};
const AI_COLORS=["#e63946","#ff9f1c","#8a5cf5","#00b4a6"];

function showToast(text){
 const t=$("toast");t.textContent=text;t.classList.remove("hidden");clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>t.classList.add("hidden"),1800);
}
function savedTrack(){
 try{const p=JSON.parse(localStorage.dgCustomCircuit||"null");return Array.isArray(p)&&p.length>=8?p:null}catch{return null}
}
function updateCustomStatus(){
 const has=!!savedTrack();const opt=$("trackSelect")?.querySelector('option[value="custom"]');if(opt)opt.disabled=!has;$("customStatus").textContent=has?"Je eigen baan is opgeslagen en beschikbaar in de baanlijst.":"Je hebt nog geen eigen baan opgeslagen.";
}
function resize(){
 W=innerWidth;H=innerHeight;canvas.width=W*DPR;canvas.height=H*DPR;canvas.style.width=W+"px";canvas.style.height=H+"px";ctx.setTransform(DPR,0,0,DPR,0,0);
 if(mode==="editor"){loadEditorScaled();draw()}else if(!running){buildTrack(selectedTrack);placeCar();draw()}
}
addEventListener("resize",resize);

function normalizePoints(points){return points.map(p=>({x:p.x/W,y:p.y/H}))}
function denormalizePoints(points){return points.map(p=>({x:p.x*W,y:p.y*H}))}
function loadEditorScaled(){
 const stored=savedTrack();editorPoints=stored?denormalizePoints(stored):[];
 $("pointCount").textContent=editorPoints.length+" baanpunten";
}
function buildTrack(trackKey=selectedTrack){
 selectedTrack=trackKey;
 customTrack=trackKey==="custom"&&!!savedTrack();
 let source;
 if(customTrack){
  source=denormalizePoints(savedTrack());
  track=source;
  trackScale=Math.min(W/1280,H/720);
 }else{
  if(!BUILTIN_TRACKS[trackKey])trackKey="dorpsring";
  const base=BUILTIN_TRACKS[trackKey].points;
  const padX=Math.max(34,W*.045),padTop=Math.max(70,H*.10),padBottom=Math.max(120,H*.18);
  const availableW=W-padX*2,availableH=H-padTop-padBottom;
  trackScale=Math.max(.38,Math.min(availableW/1170,availableH/560));
  const ox=(W-1170*trackScale)/2,oy=padTop+(availableH-560*trackScale)/2;
  track=base.map(([x,y])=>({x:ox+x*trackScale,y:oy+(y-85)*trackScale}));
 }
 buildCheckpoints();
}
function buildCheckpoints(){
 checkpoints=[];
 const count=Math.min(5,Math.max(4,Math.floor(track.length/3)));
 for(let i=1;i<=count;i++){
  const index=Math.floor(i*track.length/(count+1));
  checkpoints.push({...track[index],index});
 }
}
function placeCar(){
 if(track.length<3)return;
 const a=track[track.length-1],b=track[0],ang=Math.atan2(b.y-a.y,b.x-a.x),offset=Math.max(12,22*trackScale);
 car.x=b.x+Math.cos(ang)*offset;car.y=b.y+Math.sin(ang)*offset;car.angle=ang;car.speed=0;
 lap=1;nextCheckpoint=0;lapArmed=false;startSide=1;skid=[];createOpponents();updateHud();
}
function createOpponents(){
 opponents=[];
 if(!withOpponents||mode==="test")return;
 const a=track[track.length-1],b=track[0],ang=Math.atan2(b.y-a.y,b.x-a.x);
 for(let i=0;i<3;i++){
  const lane=(i%2===0?1:-1)*(18+Math.floor(i/2)*16)*trackScale;
  opponents.push({progress:(track.length-.42-i*.35+track.length)%track.length,lap:0,speed:.95+i*.05,lane,color:AI_COLORS[i],x:b.x,y:b.y,angle:ang,finished:false});
 }
}
function applySelectedCar(){
 const spec=CAR_TYPES[selectedCar]||CAR_TYPES.sport;
 car.w=spec.width;
 car.h=spec.length;
 car.color=localStorage.dgCarColor||car.color||"#1677ff";
}
function updateTrackMenu(){
 const select=$("trackSelect");
 if(!savedTrack()&&select.value==="custom")select.value="dorpsring";
 selectedTrack=select.value;
 localStorage.dgSelectedTrack=selectedTrack;
 if(selectedTrack==="custom"){
  $("trackDescription").textContent=savedTrack()?"Je eigen opgeslagen circuit.":"Maak eerst een eigen baan in de baanbouwer.";
 }else{
  $("trackDescription").textContent=BUILTIN_TRACKS[selectedTrack].description;
 }
}
function updateCarMenu(){
 document.querySelectorAll(".car-choice").forEach(btn=>{
  btn.classList.toggle("selected",btn.dataset.car===selectedCar);
  const preview=btn.querySelector(".car-preview");
  if(preview)preview.style.setProperty("--preview-color",car.color);
 });
}
function audioReady(){if(!sound)return false;audioCtx||=new(window.AudioContext||window.webkitAudioContext)();if(audioCtx.state==="suspended")audioCtx.resume().catch(()=>{});return true}
function tone(f=440,d=.08,type="sine",v=.04){if(!audioReady())return;const o=audioCtx.createOscillator(),g=audioCtx.createGain(),n=audioCtx.currentTime;o.type=type;o.frequency.value=f;g.gain.setValueAtTime(.0001,n);g.gain.exponentialRampToValueAtTime(v,n+.012);g.gain.exponentialRampToValueAtTime(.0001,n+d);o.connect(g);g.connect(audioCtx.destination);o.start(n);o.stop(n+d+.03)}
function startEngine(){if(!engineSoundEnabled||!audioReady()||engineOsc)return;engineOsc=audioCtx.createOscillator();engineGain=audioCtx.createGain();engineFilter=audioCtx.createBiquadFilter();engineOsc.type="sawtooth";engineOsc.frequency.value=52;engineFilter.type="lowpass";engineFilter.frequency.value=460;engineGain.gain.value=.0001;engineOsc.connect(engineFilter);engineFilter.connect(engineGain);engineGain.connect(audioCtx.destination);engineOsc.start();engineGain.gain.exponentialRampToValueAtTime(.022,audioCtx.currentTime+.2)}
function stopEngine(){if(!engineOsc)return;try{engineGain.gain.exponentialRampToValueAtTime(.0001,audioCtx.currentTime+.08);engineOsc.stop(audioCtx.currentTime+.1)}catch{}engineOsc=engineGain=engineFilter=null}
function updateEngine(){if(!engineOsc||!audioCtx)return;const rpm=Math.max(0,Math.min(1,Math.abs(car.speed)/255)),f=48+rpm*105+Math.sin(performance.now()/160)*2;engineOsc.frequency.setTargetAtTime(f,audioCtx.currentTime,.035);engineFilter.frequency.setTargetAtTime(360+rpm*850,audioCtx.currentTime,.05);engineGain.gain.setTargetAtTime(.012+rpm*.022,audioCtx.currentTime,.05)}

function distPointSegment(px,py,ax,ay,bx,by){const dx=bx-ax,dy=by-ay,l2=dx*dx+dy*dy,t=l2?Math.max(0,Math.min(1,((px-ax)*dx+(py-ay)*dy)/l2)):0;return Math.hypot(px-(ax+dx*t),py-(ay+dy*t))}
function distanceToTrack(x,y){let best=Infinity;for(let i=0;i<track.length;i++){const a=track[i],b=track[(i+1)%track.length];best=Math.min(best,distPointSegment(x,y,a.x,a.y,b.x,b.y))}return best}
function roadHalf(){return Math.max(34,ROAD_WIDTH*trackScale*.5)}
function onRoadPoint(x,y){return distanceToTrack(x,y)<roadHalf()-2}
function onRoad(){return onRoadPoint(car.x,car.y)}

function setKey(k,v){keys[k]=v}
addEventListener("keydown",e=>{
 if(["ArrowLeft","a","A"].includes(e.key))setKey("left",true);
 if(["ArrowRight","d","D"].includes(e.key))setKey("right",true);
 if(["ArrowUp","w","W"].includes(e.key))setKey("gas",true);
 if(["ArrowDown","s","S"].includes(e.key))setKey("brake",true);
 if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"," "].includes(e.key))e.preventDefault();
 if(e.key===" "&&running)$("pauseBtn").click();
});
addEventListener("keyup",e=>{if(["ArrowLeft","a","A"].includes(e.key))setKey("left",false);if(["ArrowRight","d","D"].includes(e.key))setKey("right",false);if(["ArrowUp","w","W"].includes(e.key))setKey("gas",false);if(["ArrowDown","s","S"].includes(e.key))setKey("brake",false)});
function bindHold(id,key){const el=$(id),down=e=>{e.preventDefault();setKey(key,true);el.classList.add("active")},up=e=>{e.preventDefault();setKey(key,false);el.classList.remove("active")};el.addEventListener("pointerdown",down);el.addEventListener("pointerup",up);el.addEventListener("pointercancel",up);el.addEventListener("pointerleave",up)}
bindHold("leftBtn","left");bindHold("rightBtn","right");bindHold("gasBtn","gas");bindHold("brakeBtn","brake");

canvas.addEventListener("pointerdown",e=>{
 if(mode!=="editor")return;
 const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
 if(y<150||y>H-35)return showToast("Plaats baanpunten onder het menu en boven de onderrand.");
 if(editorPoints.length&&Math.hypot(x-editorPoints.at(-1).x,y-editorPoints.at(-1).y)<25)return;
 editorPoints.push({x,y});$("pointCount").textContent=editorPoints.length+" baanpunten";draw();
});

function openEditor(){
 running=false;stopEngine();mode="editor";["startScreen","finishScreen","pauseScreen","hud","controls","pauseBtn","engineSoundBtn"].forEach(id=>$(id).classList.add("hidden"));
 $("builderPanel").classList.remove("hidden");loadEditorScaled();draw();
}
function closeEditor(){
 mode="menu";$("builderPanel").classList.add("hidden");$("startScreen").classList.remove("hidden");updateCustomStatus();buildTrack(false);placeCar();draw();
}
function validateEditor(){
 if(editorPoints.length<8){showToast("Zet minimaal 8 baanpunten.");return false}
 for(let i=0;i<editorPoints.length;i++){
  const a=editorPoints[i],b=editorPoints[(i+1)%editorPoints.length];
  if(Math.hypot(a.x-b.x,a.y-b.y)<45){showToast("Sommige baanpunten staan te dicht bij elkaar.");return false}
 }
 return true;
}
function saveEditor(){
 if(!validateEditor())return false;
 localStorage.dgCustomCircuit=JSON.stringify(normalizePoints(editorPoints));updateCustomStatus();showToast("Baan opgeslagen.");return true;
}
function startRace(trackKey=selectedTrack,test=false){
 if(trackKey==="custom"&&!savedTrack())return showToast("Bouw en sla eerst een eigen baan op.");
 if(mode==="editor"&&!saveEditor())return;
 selectedTrack=trackKey;
 localStorage.dgSelectedTrack=selectedTrack;
 lastRaceKind=trackKey;
 mode=test?"test":"race";
 withOpponents=!test&&$("opponentsToggle").checked;
 applySelectedCar();
 buildTrack(trackKey);
 placeCar();
 running=true;paused=false;startTime=performance.now();pausedTotal=0;last=performance.now();
 ["startScreen","finishScreen","pauseScreen","builderPanel","infoScreen"].forEach(id=>$(id).classList.add("hidden"));
 ["hud","controls","pauseBtn","engineSoundBtn"].forEach(id=>$(id).classList.remove("hidden"));
 $("position").style.display=withOpponents?"":"none";
 tone(520,.08,"square",.045);setTimeout(()=>tone(720,.1,"square",.045),100);startEngine();requestAnimationFrame(loop);
}
function finishRace(){
 running=false;stopEngine();const total=performance.now()-startTime-pausedTotal;
 const playerProgress=TOTAL_LAPS*track.length;let place=1;
 for(const ai of opponents)if(ai.lap*track.length+ai.progress>playerProgress)place++;
 const isBest=!best||total<best;if(isBest){best=total;localStorage.dgCircuitBest=String(best)}
 $("finishTitle").textContent=mode==="test"?"Test voltooid":isBest?"Nieuwe beste tijd!":"Finish!";
 $("finalTime").textContent="Tijd: "+formatTime(total);
 $("positionText").textContent=withOpponents?"Positie: "+place+" van "+(opponents.length+1):"";
 $("bestTime").textContent="Beste tijd: "+formatTime(best);
 ["hud","controls","pauseBtn","engineSoundBtn"].forEach(id=>$(id).classList.add("hidden"));$("finishScreen").classList.remove("hidden");
 $("editAgainBtn").classList.toggle("hidden",lastRaceKind!=="custom");tone(784,.15,"triangle",.05);setTimeout(()=>tone(1047,.22,"triangle",.055),160);
}
function backToStart(){running=false;paused=false;stopEngine();mode="menu";["hud","controls","pauseBtn","engineSoundBtn","pauseScreen","finishScreen","builderPanel","infoScreen"].forEach(id=>$(id).classList.add("hidden"));$("startScreen").classList.remove("hidden");buildTrack(selectedTrack);placeCar();updateCustomStatus();updateTrackMenu();draw()}

function update(dt){
 const spec=CAR_TYPES[selectedCar]||CAR_TYPES.sport,road=onRoad(),accel=road?spec.accel:70,max=road?spec.maxSpeed:78,reverse=-68;
 if(keys.gas)car.speed+=accel*dt;if(keys.brake){if(car.speed>10)car.speed-=245*dt;else car.speed-=95*dt}
 if(!keys.gas&&!keys.brake){const drag=road?48:125;if(Math.abs(car.speed)<=drag*dt)car.speed=0;else car.speed-=Math.sign(car.speed)*drag*dt}
 car.speed=Math.max(reverse,Math.min(max,car.speed));
 const steer=(keys.right?1:0)-(keys.left?1:0);if(Math.abs(car.speed)>2&&steer){const factor=Math.min(1,Math.abs(car.speed)/65),grip=road?1:.72;car.angle+=steer*spec.turn*factor*grip*dt*Math.sign(car.speed)}
 const ox=car.x,oy=car.y;car.x+=Math.cos(car.angle)*car.speed*dt;car.y+=Math.sin(car.angle)*car.speed*dt;car.x=Math.max(5,Math.min(W-5,car.x));car.y=Math.max(5,Math.min(H-5,car.y));
 if(!road&&Math.abs(car.speed)>42){skid.push({x:ox,y:oy,x2:car.x,y2:car.y,life:1});if(skid.length>190)skid.shift()}skid.forEach(m=>m.life-=dt*.12);skid=skid.filter(m=>m.life>0);
 updateOpponents(dt);checkLap();updateEngine();updateHud();
}
function updateOpponents(dt){
 for(const ai of opponents){
  if(ai.finished)continue;
  ai.progress+=dt*(1.55+ai.speed*.45);
  if(ai.progress>=track.length){ai.progress-=track.length;ai.lap++;if(ai.lap>=TOTAL_LAPS)ai.finished=true}
  const i=Math.floor(ai.progress)%track.length,t=ai.progress-Math.floor(ai.progress),a=track[i],b=track[(i+1)%track.length],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
  ai.angle=Math.atan2(dy,dx);ai.x=a.x+dx*t-dy/len*ai.lane;ai.y=a.y+dy*t+dx/len*ai.lane;
 }
}
function checkLap(){
 if(!lapArmed&&nextCheckpoint<checkpoints.length){const cp=checkpoints[nextCheckpoint],radius=Math.max(58,105*trackScale);if(Math.hypot(car.x-cp.x,car.y-cp.y)<radius){nextCheckpoint++;if(nextCheckpoint>=checkpoints.length)lapArmed=true}}
 const a=track.at(-1),b=track[0],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1,tx=dx/len,ty=dy/len,nx=-ty,ny=tx,rx=car.x-b.x,ry=car.y-b.y,side=rx*tx+ry*ty,lateral=Math.abs(rx*nx+ry*ny);
 if(lapArmed&&startSide<0&&side>=0&&lateral<roadHalf()*.92&&car.speed>5){
  if(lap>=TOTAL_LAPS){startSide=side;return finishRace()}lap++;nextCheckpoint=0;lapArmed=false;tone(660,.09,"square",.04);updateHud()
 }startSide=side;
}
function playerProgress(){
 let nearest=0,bestD=Infinity;for(let i=0;i<track.length;i++){const d=Math.hypot(car.x-track[i].x,car.y-track[i].y);if(d<bestD){bestD=d;nearest=i}}
 return (lap-1)*track.length+nearest;
}
function formatTime(ms){const min=Math.floor(ms/60000),sec=Math.floor(ms%60000/1000),mil=Math.floor(ms%1000);return String(min).padStart(2,"0")+":"+String(sec).padStart(2,"0")+"."+String(mil).padStart(3,"0")}
function updateHud(){
 $("lap").textContent="Ronde "+lap+" / "+TOTAL_LAPS;$("speed").textContent=Math.round(Math.abs(car.speed)*1.05)+" km/u";$("surface").textContent=onRoad()?"Asfalt":"Gras";
 if(running&&!paused)$("timer").textContent=formatTime(performance.now()-startTime-pausedTotal);
 if(withOpponents){let place=1,p=playerProgress();for(const ai of opponents)if(ai.lap*track.length+ai.progress>p)place++;$("position").textContent=place+" / "+(opponents.length+1)}
}
function path(points=track){ctx.beginPath();const last=points.at(-1),first=points[0];ctx.moveTo((last.x+first.x)/2,(last.y+first.y)/2);for(let i=0;i<points.length;i++){const p=points[i],n=points[(i+1)%points.length];ctx.quadraticCurveTo(p.x,p.y,(p.x+n.x)/2,(p.y+n.y)/2)}ctx.closePath()}
function drawBackground(){ctx.fillStyle="#316d3b";ctx.fillRect(0,0,W,H);ctx.globalAlpha=.1;ctx.fillStyle="#0e3c1c";for(let y=0;y<H;y+=30)for(let x=(y/30)%2?15:0;x<W;x+=30)ctx.fillRect(x,y,15,15);ctx.globalAlpha=1}
function drawTrack(){
 if(track.length<3)return;ctx.save();ctx.lineJoin="round";ctx.lineCap="round";
 path();ctx.strokeStyle="#f6f1df";ctx.lineWidth=ROAD_WIDTH*trackScale+18;ctx.stroke();
 path();ctx.setLineDash([18,18]);ctx.strokeStyle="#d8342f";ctx.lineWidth=ROAD_WIDTH*trackScale+18;ctx.stroke();
 path();ctx.setLineDash([]);ctx.strokeStyle="#303238";ctx.lineWidth=ROAD_WIDTH*trackScale;ctx.stroke();
 path();ctx.setLineDash([18,18]);ctx.strokeStyle="rgba(255,255,255,.22)";ctx.lineWidth=3;ctx.stroke();ctx.restore();drawStartLine();
}
function drawStartLine(){if(track.length<2)return;const a=track.at(-1),b=track[0],ang=Math.atan2(b.y-a.y,b.x-a.x),size=(ROAD_WIDTH*trackScale)/10;for(let i=0;i<10;i++)for(let row=-1;row<=0;row++){ctx.fillStyle=(i+row)%2===0?"#fff":"#111";ctx.save();ctx.translate(b.x,b.y);ctx.rotate(ang);ctx.fillRect(row*size,(i-5)*size,size,size);ctx.restore()}}
function drawVehicle(v,isPlayer=false){
 const scale=Math.max(.65,trackScale);
 const spec=isPlayer?(CAR_TYPES[selectedCar]||CAR_TYPES.sport):CAR_TYPES.sport;
 const w=(isPlayer?spec.width:18)*scale,h=(isPlayer?spec.length:34)*scale;
 ctx.save();ctx.translate(v.x,v.y);ctx.rotate(v.angle);
 ctx.fillStyle="rgba(0,0,0,.32)";ctx.fillRect(-h/2+3,-w/2+4,h,w);
 ctx.fillStyle="#111";
 ctx.fillRect(-h*.34,-w*.72,h*.2,w*.23);ctx.fillRect(h*.14,-w*.72,h*.2,w*.23);
 ctx.fillRect(-h*.34,w*.49,h*.2,w*.23);ctx.fillRect(h*.14,w*.49,h*.2,w*.23);
 ctx.fillStyle=v.color;
 if(isPlayer&&selectedCar==="formula"){
  ctx.fillRect(-h*.42,-w*.28,h*.84,w*.56);
  ctx.fillRect(-h*.48,-w*.48,h*.18,w*.96);
  ctx.fillRect(h*.30,-w*.62,h*.12,w*1.24);
 }else{
  ctx.beginPath();
  const radius=selectedCar==="classic"&&isPlayer?8*scale:5*scale;
  ctx.roundRect(-h/2,-w/2,h,w,radius);ctx.fill();
 }
 ctx.fillStyle="#bfe8ff";
 if(isPlayer&&selectedCar==="formula"){
  ctx.fillRect(-h*.08,-w*.22,h*.22,w*.44);
 }else{
  ctx.fillRect(-h*.1,-w*.34,h*.28,w*.68);
 }
 if(isPlayer&&selectedCar==="rally"){
  ctx.fillStyle="#fff";ctx.fillRect(-h*.38,-w*.06,h*.78,w*.12);
  ctx.fillStyle="#111";ctx.beginPath();ctx.arc(h*.28,-w*.23,2.5*scale,0,7);ctx.fill();ctx.beginPath();ctx.arc(h*.28,w*.23,2.5*scale,0,7);ctx.fill();
 }
 if(isPlayer){ctx.fillStyle="#ffd52f";ctx.fillRect(h*.3,-w*.2,h*.15,w*.4)}
 ctx.restore();
}
function drawEditor(){
 drawBackground();
 if(editorPoints.length>=2){ctx.save();ctx.lineJoin="round";ctx.lineCap="round";ctx.beginPath();ctx.moveTo(editorPoints[0].x,editorPoints[0].y);for(let i=1;i<editorPoints.length;i++)ctx.lineTo(editorPoints[i].x,editorPoints[i].y);if(editorPoints.length>=3)ctx.closePath();ctx.strokeStyle="rgba(255,255,255,.35)";ctx.lineWidth=ROAD_WIDTH*Math.min(W/1280,H/720);ctx.stroke();ctx.strokeStyle="#303238";ctx.lineWidth=Math.max(40,ROAD_WIDTH*Math.min(W/1280,H/720)-16);ctx.stroke();ctx.restore()}
 editorPoints.forEach((p,i)=>{ctx.beginPath();ctx.arc(p.x,p.y,i===0?9:6,0,7);ctx.fillStyle=i===0?"#ffd54a":"#fff";ctx.fill();ctx.fillStyle="#111";ctx.font="bold 10px system-ui";ctx.textAlign="center";ctx.fillText(String(i+1),p.x,p.y+3)});
 if(editorPoints.length<2){ctx.fillStyle="rgba(255,255,255,.65)";ctx.font="700 22px system-ui";ctx.textAlign="center";ctx.fillText("Tik om je eerste baanpunt te plaatsen",W/2,H/2)}
}
function drawSkid(){ctx.lineWidth=Math.max(2,3*trackScale);skid.forEach(m=>{ctx.strokeStyle=`rgba(25,20,16,${m.life*.42})`;ctx.beginPath();ctx.moveTo(m.x,m.y);ctx.lineTo(m.x2,m.y2);ctx.stroke()})}
function drawBrand(){ctx.save();ctx.globalAlpha=.14;ctx.fillStyle="#fff";ctx.font=`900 ${Math.max(13,22*trackScale)}px system-ui`;ctx.textAlign="center";ctx.fillText("DORPSGARAGE",W*.5,H*.5);ctx.font=`700 ${Math.max(9,13*trackScale)}px system-ui`;ctx.fillText(customTrack?"EIGEN CIRCUIT":(BUILTIN_TRACKS[selectedTrack]?.name||"CIRCUIT RACER"),W*.5,H*.5+22*trackScale);ctx.restore()}
function draw(){if(mode==="editor")return drawEditor();drawBackground();drawTrack();drawSkid();drawBrand();opponents.forEach(o=>drawVehicle(o));drawVehicle(car,true)}
function loop(t){if(!running||paused)return;const dt=Math.min(.033,(t-last)/1000);last=t;update(dt);draw();if(running&&!paused)requestAnimationFrame(loop)}

function openInfo(){
 ["startScreen","finishScreen","pauseScreen","builderPanel","infoScreen"].forEach(id=>$(id).classList.add("hidden"));
 $("infoScreen").classList.remove("hidden");
}
function closeInfo(){
 $("infoScreen").classList.add("hidden");
 $("startScreen").classList.remove("hidden");
}
$("infoBtn").onclick=openInfo;
$("infoCloseBtn").onclick=closeInfo;
$("infoBottomCloseBtn").onclick=closeInfo;
$("startBtn").onclick=()=>startRace($("trackSelect").value,false);
$("builderBtn").onclick=openEditor;
$("builderExitBtn").onclick=closeEditor;
$("undoPointBtn").onclick=()=>{editorPoints.pop();$("pointCount").textContent=editorPoints.length+" baanpunten";draw()};
$("clearTrackBtn").onclick=()=>{editorPoints=[];$("pointCount").textContent="0 baanpunten";draw()};
$("saveTrackBtn").onclick=saveEditor;
$("testTrackBtn").onclick=()=>startRace("custom",true);
$("raceTrackBtn").onclick=()=>startRace("custom",false);
$("restartBtn").onclick=()=>startRace(lastRaceKind,mode==="test");
$("editAgainBtn").onclick=openEditor;
$("finishHomeBtn").onclick=backToStart;
$("pauseBtn").onclick=()=>{if(!running)return;paused=true;pauseStarted=performance.now();stopEngine();$("pauseScreen").classList.remove("hidden");$("controls").classList.add("hidden");tone(350,.07,"square",.025)};
$("resumeBtn").onclick=()=>{pausedTotal+=performance.now()-pauseStarted;paused=false;$("pauseScreen").classList.add("hidden");$("controls").classList.remove("hidden");last=performance.now();startEngine();tone(480,.08,"square",.025);requestAnimationFrame(loop)};
$("quitBtn").onclick=backToStart;
$("trackSelect").value=(selectedTrack==="custom"&&!savedTrack())?"dorpsring":selectedTrack;
$("trackSelect").onchange=()=>{updateTrackMenu();if(!running){buildTrack(selectedTrack);placeCar();draw()}};
$("carColor").value=car.color;
$("carColor").oninput=e=>{car.color=e.target.value;localStorage.dgCarColor=car.color;updateCarMenu();draw()};
document.querySelectorAll(".car-choice").forEach(btn=>btn.onclick=()=>{
 selectedCar=btn.dataset.car;
 localStorage.dgCarType=selectedCar;
 applySelectedCar();
 updateCarMenu();
 draw();
});
$("soundBtn").onclick=()=>{sound=!sound;localStorage.dgCircuitSound=sound?"on":"off";$("soundBtn").textContent="Geluid: "+(sound?"aan":"uit");if(!sound)stopEngine();else{audioReady();tone(580,.08)}};
$("engineSoundBtn").onclick=()=>{engineSoundEnabled=!engineSoundEnabled;localStorage.dgCircuitEngine=engineSoundEnabled?"on":"off";$("engineSoundBtn").textContent=engineSoundEnabled?"🚗🔊":"🚗🔇";if(engineSoundEnabled&&running&&!paused)startEngine();else stopEngine()};
$("soundBtn").textContent="Geluid: "+(sound?"aan":"uit");$("engineSoundBtn").textContent=engineSoundEnabled?"🚗🔊":"🚗🔇";
applySelectedCar();updateCustomStatus();updateTrackMenu();updateCarMenu();resize();if("serviceWorker"in navigator)navigator.serviceWorker.register("sw.js").catch(()=>{});
