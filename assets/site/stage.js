/* Direction E hero stage: drag, throw and float the card and the receipt.
   Same idea as GSAP Draggable with inertia (bounds, throw, press to bring to front),
   written without a library because the site only runs its own scripts. */
(function(){
  var stage=document.querySelector('.stage'); if(!stage) return;
  var items=[].slice.call(stage.querySelectorAll('[data-drag]'));
  var card=stage.querySelector('.card');
  var reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  var z=10;
  /* entrance: items pop up from below (CSS), then settle; drop the class once done */
  items.forEach(function(el){ el.addEventListener('animationend',function(e){ if(e.animationName==='popcorn') el.classList.remove('pop'); }); });
  var state=items.map(function(el){return {el:el,x:0,y:0,vx:0,vy:0,r:0,drag:false,raf:0};});

  function apply(s){ s.el.style.transform='translate3d('+s.x.toFixed(1)+'px,'+s.y.toFixed(1)+'px,0) rotate('+s.r.toFixed(2)+'deg)'; }
  function limits(s){
    /* keep the item inside the stage, with a little room to spare */
    var st=stage.getBoundingClientRect(), el=s.el, w=el.offsetWidth, h=el.offsetHeight;
    var left0=el.offsetLeft, top0=el.offsetTop;
    var m=40; return {minX:-left0-m, maxX:st.width-left0-w+m, minY:-top0-m, maxY:st.height-top0-h+m};
  }
  function front(s){ s.el.style.zIndex=++z; }

  state.forEach(function(s){
    var el=s.el, px=0, py=0, ox=0, oy=0, lt=0, moved=0, id=null;
    el.addEventListener('pointerdown',function(e){
      if(e.button>0) return;
      el.classList.remove('pop');
      id=e.pointerId; el.setPointerCapture(id);
      cancelAnimationFrame(s.raf); s.drag=true; moved=0;
      el.classList.add('dragging'); front(s);
      ox=e.clientX-s.x; oy=e.clientY-s.y; px=e.clientX; py=e.clientY; lt=performance.now();
    });
    el.addEventListener('pointermove',function(e){
      if(!s.drag||e.pointerId!==id) return;
      var now=performance.now(), dt=Math.max(1,now-lt);
      var nx=e.clientX-ox, ny=e.clientY-oy;
      s.vx=s.vx*.6+((nx-s.x)/dt*16)*.4; s.vy=s.vy*.6+((ny-s.y)/dt*16)*.4;
      moved+=Math.abs(e.clientX-px)+Math.abs(e.clientY-py);
      var L=limits(s); nx=Math.max(L.minX,Math.min(L.maxX,nx)); ny=Math.max(L.minY,Math.min(L.maxY,ny));
      s.x=nx; s.y=ny; px=e.clientX; py=e.clientY; lt=now;
      s.r=Math.max(-10,Math.min(10,s.vx*.6));
      apply(s);
    });
    function end(e){
      if(!s.drag||e.pointerId!==id) return;
      s.drag=false; el.classList.remove('dragging');
      if(moved<4){ s.vx=s.vy=0; }
      glide(s);
    }
    el.addEventListener('pointerup',end); el.addEventListener('pointercancel',end);
  });

  /* After release: keep moving, slow down, bounce softly off the stage edges, settle upright. */
  function glide(s){
    var L=limits(s);
    (function step(){
      if(reduce){ s.vx=s.vy=0; }
      s.x+=s.vx; s.y+=s.vy; s.vx*=.92; s.vy*=.92;
      if(s.x<L.minX){s.x=L.minX;s.vx=-s.vx*.5;} if(s.x>L.maxX){s.x=L.maxX;s.vx=-s.vx*.5;}
      if(s.y<L.minY){s.y=L.minY;s.vy=-s.vy*.5;} if(s.y>L.maxY){s.y=L.maxY;s.vy=-s.vy*.5;}
      s.r+=(0-s.r)*.12;
      apply(s);
      if(Math.abs(s.vx)+Math.abs(s.vy)>.05||Math.abs(s.r)>.05) s.raf=requestAnimationFrame(step);
    })();
  }

  /* Shine on the card follows the pointer, and the card leans a little toward it. */
  if(card&&!reduce){
    card.addEventListener('pointermove',function(e){
      if(e.pointerType==='touch') return;
      var r=card.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
      card.style.setProperty('--mx',(x*100).toFixed(1)+'%');card.style.setProperty('--my',(y*100).toFixed(1)+'%');
      card.style.setProperty('--ry',((x*2-1)*7).toFixed(2)+'deg');card.style.setProperty('--rx',((1-y*2)*5).toFixed(2)+'deg');
    });
    card.addEventListener('pointerleave',function(){['--mx','--my','--rx','--ry'].forEach(function(p){card.style.removeProperty(p);});});
  }
  addEventListener('resize',function(){ state.forEach(function(s){ s.x=s.y=s.r=0; apply(s); }); });
})();
