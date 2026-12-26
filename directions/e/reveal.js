/* Direction E demo: pinned scroll reveal.
   Adapted from the opening film on Zachariah's portfolio (atlas.js, "Pinned reveal"):
   the phone starts half hidden beside the copy; scrolling lifts the copy away and brings
   the phone up to the centre, where it holds before the page moves on.
   Wide screens pin; phones and tablets get a scroll-linked glide. Off for reduced motion. */
(function(){
  var sec=document.getElementById('demo'); if(!sec) return;
  var stick=sec.querySelector('.demo-stick'), stage=sec.querySelector('.demo-stage'), copy=sec.querySelector('.demo-copy');
  var nav=document.querySelector('.nav');
  var roomy=matchMedia('(min-width: 1000px) and (min-height: 640px)'), stillness=matchMedia('(prefers-reduced-motion: reduce)');
  var pinned=false, g=null, queued=false;
  var clamp=function(v){return Math.max(0,Math.min(1,v));};
  var ease=function(t){return t*t*(3-2*t);};
  function measure(){
    var navH=nav?nav.offsetHeight:66;
    sec.style.setProperty('--navh',navH+'px');
    var H=innerHeight-navH, W=stick.clientWidth;
    var pw=stage.offsetWidth, ph=stage.offsetHeight;
    var endS=Math.min(1.06,(H-140)/ph), startS=endS*.94;
    var run=innerHeight*.8, hold=innerHeight*.3;
    sec.style.height=(H+run+hold)+'px';
    var startX=Math.min(W*.72-pw*startS/2, W-pw*startS-40);
    g={navH:navH,run:run,
      start:{x:startX,y:H*.5,s:startS},
      end:{x:(W-pw*endS)/2,y:Math.max(24,(H-64-ph*endS)/2),s:endS}};
  }
  function paint(){
    queued=false; if(!pinned) return;
    var p=clamp((g.navH-sec.getBoundingClientRect().top)/g.run), e=ease(p);
    var mix=function(a,b){return a+(b-a)*e;};
    stage.style.transform='translate3d('+mix(g.start.x,g.end.x)+'px,'+mix(g.start.y,g.end.y)+'px,0) scale('+mix(g.start.s,g.end.s)+')';
    var gone=clamp(p/.45), eg=ease(gone);
    copy.style.opacity=1-gone;
    copy.style.transform='translate3d('+(-60*eg)+'px,calc(-50% + '+(-90*eg)+'px),0)';
    copy.style.pointerEvents=gone>.6?'none':'';
    stick.style.setProperty('--veil',clamp(1-p/.6));
    stick.style.setProperty('--cap',clamp((p-.75)/.25));
  }
  /* Phones and tablets: no pinning (it fights touch scrolling). Instead the phone glides in
     from the side, tilted and a little smaller, and settles straight and centred as it
     reaches the middle of the screen; the copy slides in from the other side. */
  var sliding=false;
  function slide(){
    queued=false; if(!sliding) return;
    var vh=innerHeight;
    var r=stage.getBoundingClientRect();
    var p=clamp((vh-r.top)/(vh*.75)), e=ease(p);
    var dx=Math.min(innerWidth*.42,300)*(1-e);
    stage.style.transform='translate3d('+dx.toFixed(1)+'px,'+(40*(1-e)).toFixed(1)+'px,0) rotate('+(9*(1-e)).toFixed(2)+'deg) scale('+(.84+.16*e).toFixed(3)+')';
    stage.style.opacity=(.25+.75*e).toFixed(3);
    var c=copy.getBoundingClientRect();
    var q=ease(clamp((vh-c.top)/(vh*.55)));
    copy.style.transform='translate3d('+(-36*(1-q)).toFixed(1)+'px,0,0)';
    copy.style.opacity=(.15+.85*q).toFixed(3);
  }
  function queue(){ if(!queued){queued=true;requestAnimationFrame(pinned?paint:slide);} }
  function arrange(){
    var want=roomy.matches&&!stillness.matches;
    var wantSlide=!roomy.matches&&!stillness.matches;
    if(want!==pinned||wantSlide!==sliding){
      pinned=want; sliding=wantSlide;
      sec.classList.toggle('is-pinned',pinned); sec.classList.toggle('is-sliding',sliding);
      [stage,copy].forEach(function(el){el.removeAttribute('style');}); sec.style.height='';
    }
    if(pinned){ measure(); paint(); }
    if(sliding){ slide(); }
  }
  addEventListener('scroll',queue,{passive:true});
  addEventListener('resize',arrange);
  roomy.addEventListener('change',arrange); stillness.addEventListener('change',arrange);
  arrange();
})();
