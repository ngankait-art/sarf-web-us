/* Direction E demo: pinned scroll reveal.
   Adapted from the opening film on Zachariah's portfolio (atlas.js, "Pinned reveal"):
   the phone starts half hidden beside the copy; scrolling lifts the copy away and brings
   the phone up to the centre, where it holds before the page moves on.
   Wide screens only, and off for people who ask for reduced motion. */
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
  function queue(){ if(!queued){queued=true;requestAnimationFrame(paint);} }
  function arrange(){
    var want=roomy.matches&&!stillness.matches;
    if(want!==pinned){
      pinned=want; sec.classList.toggle('is-pinned',pinned);
      if(!pinned){ [stage,copy].forEach(function(el){el.removeAttribute('style');}); sec.style.height=''; }
    }
    if(pinned){ measure(); paint(); }
  }
  addEventListener('scroll',queue,{passive:true});
  addEventListener('resize',arrange);
  roomy.addEventListener('change',arrange); stillness.addEventListener('change',arrange);
  arrange();
})();
