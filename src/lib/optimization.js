async function loadArchive(base){
  const get=async name=>{const r=await fetch(base+name);if(!r.ok)throw Error(name);return r};
  const [meta,bytes]=await Promise.all([get('geometry.json').then(r=>r.json()),get('geometry.bin.gz').then(r=>r.arrayBuffer())]);
  // Some origins transparently decode .gz; tolerate both forms.
  const bin=new Uint8Array(bytes)[0]===0x1f ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : bytes;
  const slice=(key,i)=>{
    const [offset,...shape]=meta.fields[key], stride=shape.slice(1).reduce((a,b)=>a*b,1);
    const T=['active','observed'].includes(key)?Uint8Array:Float32Array;
    return new T(bin,offset+i*stride*T.BYTES_PER_ELEMENT,stride);
  };
  return {...meta,slice};
}

export function mountOptimization(lab){
  const q=s=>lab.querySelector(s),frame=q('iframe'), base=lab.dataset.base, seek=q('[data-seek]'), capture=q('[data-capture]');
  const obs=q('[data-observations]'), retry=q('[data-load]');
  const detail=lab.closest('[data-detail]');
  let loading=false, pauseBoth=()=>{};
  async function start(){
    if(loading || frame.hasAttribute('src'))return;
    loading=true; retry.hidden=true;
    try{
      frame.hidden=false;frame.style.visibility='hidden';frame.src=base+'optimization.html';
      const [archive,{default:states}]=await Promise.all([loadArchive(base),import('./optimization-states.json')]);
      let viewer;
      for(let i=0;i<240;i++){
        viewer=frame.contentWindow?.__viserMutable;
        if(viewer?.nodeRefFromName['/3D landmarks'])break;
        await new Promise(r=>setTimeout(r,100));
      }
      if(!viewer?.nodeRefFromName['/3D landmarks'])throw Error('WebGL unavailable');
      // Viser paints its canvas wrapper and Mantine paints the iframe body.
      // Keep the embedded viewport transparent without changing Viser's controls
      // or modifying the standalone generated replay.
      const embedStyle=frame.contentDocument.createElement('style');
      embedStyle.textContent='html{color-scheme:normal!important}html,body,#root,#root div:has(canvas),#root canvas{background-color:transparent!important}';
      frame.contentDocument.head.append(embedStyle);
      const send=(type,name,props)=>viewer.messageQueue.push({type,name,owner:'',...props});
      // Use the viewer realm's typed-array constructor: native precision dispatch uses instanceof.
      const geometry=(name,p)=>send('SceneNodeUpdateMessage',name,{updates:{points:new frame.contentWindow.Float32Array(p.buffer,p.byteOffset,p.length)}});
      let selected=0, current=14, last=-1, landmarks, active;
      function paint(){
        const row=states[selected];
        if(last!==selected){
          const centers=archive.slice('centers',selected);
          const path=new Float32Array((centers.length-3)*2);
          for(let j=0;j<centers.length-3;j+=3)path.set(centers.subarray(j,j+6),j*2);
          geometry('/Camera trajectory',path);geometry('/Camera centers',centers);
          geometry('/Ray map',archive.slice('rays',selected));
          landmarks=archive.slice('points',selected);active=archive.slice('active',selected);
          const xyz=new Float32Array(row.landmarks*3);
          for(let j=0,n=0;j<active.length;j++)if(active[j]){xyz.set(landmarks.subarray(3*j,3*j+3),3*n++);}
          geometry('/3D landmarks',xyz);
          seek.value=selected;seek.setAttribute('aria-valuetext','State '+(selected+1)+', trial '+row.trial);
          q('[data-display]').textContent='Trial '+row.trial.toLocaleString('en-US')+' / '+states[states.length-1].trial.toLocaleString('en-US');
          q('[data-outcome]').textContent='State '+(selected+1)+' / '+states.length;
          q('[data-count]').textContent=row.landmarks.toLocaleString('en-US');
          q('[data-back]').disabled=selected===0;q('[data-next]').disabled=selected===states.length-1;
          last=selected;
        }
        const pose=archive.slice('poses',selected).subarray(current*7,current*7+7), position=Array.from(pose.subarray(0,3));
        send('SetOrientationMessage','/Ray map',{wxyz:Array.from(pose.subarray(3))});
        send('SetPositionMessage','/Ray map',{position});
        let n=0;
        if(obs.checked){
          const membership=archive.slice('observed',current),segments=new Float32Array(row.landmarks*6);
          for(let j=0;j<active.length;j++)if(active[j]&&membership[j]){
            segments.set(position,n*6);segments.set(landmarks.subarray(3*j,3*j+3),n*6+3);n++;
          }
          if(n)geometry('/Observations',segments.subarray(0,n*6));
        }
        send('SetSceneNodeVisibilityMessage','/Observations',{visible:n>0});
        q('[data-visible]').textContent=obs.checked?' · Observed here: '+n.toLocaleString('en-US'):'';
        capture.value=current;
        const label='Frame '+current+' · '+archive.times[current].toFixed(2)+' s · '+(archive.frames.includes(current)?'estimated keyframe':'interpolated pose');
        q('[data-capture-label]').textContent=label;capture.setAttribute('aria-valuetext',label);
        viewer.requestRender();
      }

      // Two independent clocks: seeking/pausing one never moves the other.
      const timers={state:0,capture:0};
      function playing(which,on){
        const b=q('[data-play='+which+']');clearTimeout(timers[which]);timers[which]=0;
        b.textContent=on?'Pause':'Play';b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',b.textContent+' '+(which==='state'?'optimization':'camera motion'));
        if(!on)return;
        const tick=()=>{
          if(which==='state')selected=(selected+1)%states.length;
          else current=(current+1)%archive.times.length;
          paint();schedule();
        };
        const schedule=()=>{timers[which]=setTimeout(tick,which==='state'?500:1000*(current+1<archive.times.length?archive.times[current+1]-archive.times[current]:archive.times[1]-archive.times[0]))};
        schedule();
      }
      pauseBoth=()=>{playing('state',false);playing('capture',false)};
      for(const which of Object.keys(timers))q('[data-play='+which+']').onclick=()=>playing(which,!timers[which]);
      function go(i){playing('state',false);selected=i;paint()}
      seek.oninput=()=>go(+seek.value);q('[data-next]').onclick=()=>go(selected+1);q('[data-back]').onclick=()=>go(selected-1);
      capture.oninput=()=>{playing('capture',false);current=+capture.value;paint()};obs.onchange=paint;
      const theme=()=>{
        const key=document.documentElement.dataset.theme,dark=key==='dark'||(key!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);
        viewer.messageQueue.push({type:'ThemeConfigurationMessage',titlebar_content:null,control_layout:'floating',control_width:'medium',dark_mode:dark,show_logo:false,show_share_button:false,colors:null});
        viewer.requestRender();
      };
      theme();paint();
      document.addEventListener('usf-theme-change',theme);
      new MutationObserver(theme).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change',theme);
      document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseBoth()});
      new IntersectionObserver(es=>{if(!es[0].isIntersecting)pauseBoth()}).observe(lab);
      q('.opt-cover').hidden=q('.opt-posters').hidden=true;q('.opt-controls').hidden=false;frame.style.visibility='';
    }catch(e){
      console.warn('Geometry playback:',e);frame.removeAttribute('src');frame.hidden=true;retry.hidden=false;q('[data-help]').textContent='Viewer unavailable. Check that WebGL is enabled.';
    }finally{loading=false}
  }
  retry.onclick=start;
  if(detail){
    const opened=()=>{if(detail.hidden)pauseBoth();else void start()};
    new MutationObserver(opened).observe(detail,{attributes:true,attributeFilter:['hidden']});opened();
  }else new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting))void start()}).observe(lab);
}
