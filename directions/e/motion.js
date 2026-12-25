/* Direction E motion: scroll reveals, staggered groups, count-ups, small feedback.
   Vanilla JS (the site's CSP allows only its own scripts). Off for reduced motion. */
(function(){
  var root=document.documentElement;
  root.classList.add('mo-ready');
  if(!root.classList.contains('mo')) return;
  var groups=[
    ['.sec .lab, .sec .h2, .sec .lede', 0.08],
    ['.math .controls, .math .receive', 0.12],
    ['.tl li, .zero-line', 0.07],
    ['.step', 0.14],
    ['.ct tbody tr', 0.07],
    ['.feat', 0.09],
    ['.faq details', 0.06],
    ['.cta .h2, .cta p, .cta .btn', 0.12],
    ['.notes li', 0.05]
  ];
  var all=[];
  groups.forEach(function(g){
    var els=[].slice.call(document.querySelectorAll(g[0])), byParent=new Map();
    els.forEach(function(el){
      var p=el.parentElement, i=byParent.get(p)||0; byParent.set(p,i+1);
      el.style.setProperty('--d',(Math.min(i,8)*g[1]).toFixed(2)+'s');
      all.push(el);
    });
  });
  var io=new IntersectionObserver(function(es){
    es.forEach(function(e){ if(e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); if(e.target.id==='c-r'||e.target.querySelector&&e.target.querySelector('#c-r')) countReceive(); } });
  },{rootMargin:'0px 0px -8% 0px',threshold:0.12});
  all.forEach(function(el){ io.observe(el); });

  /* count-ups */
  function money(n,dec){ return '$'+n.toLocaleString('en-US',{minimumFractionDigits:dec,maximumFractionDigits:dec}); }
  function countTo(el,target,dec,dur,prefix){
    var st=null; prefix=prefix||'';
    function f(ts){ if(!st)st=ts; var k=Math.min((ts-st)/dur,1), ez=1-Math.pow(1-k,3);
      el.textContent=prefix+money(target*ez,dec); if(k<1)requestAnimationFrame(f); }
    requestAnimationFrame(f);
  }
  var fact=document.querySelector('.facts div:first-child b');
  if(fact){ fact.textContent='$0'; setTimeout(function(){ countTo(fact,1500,0,1300); },700); }
  var counted=false;
  function countReceive(){
    if(counted) return; counted=true;
    var r=document.getElementById('c-r'); if(!r) return;
    var v=parseFloat(r.textContent.replace(/[^0-9.]/g,''))||0; countTo(r,v,2,1100);
  }

  /* little bump when the sliders change the amount */
  ['c-e','c-b'].forEach(function(id){
    var s=document.getElementById(id); if(!s) return;
    s.addEventListener('input',function(){
      ['c-r','t0'].forEach(function(x){ var el=document.getElementById(x); if(!el) return;
        el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); });
    });
  });

  /* thin amber scroll progress bar and nav shadow */
  var bar=document.createElement('div'); bar.className='scroll-bar'; bar.setAttribute('aria-hidden','true'); document.body.appendChild(bar);
  var nav=document.querySelector('.nav'), ticking=false;
  function onScroll(){
    if(ticking) return; ticking=true;
    requestAnimationFrame(function(){
      var h=document.documentElement.scrollHeight-innerHeight, p=h>0?scrollY/h:0;
      bar.style.transform='scaleX('+p.toFixed(4)+')';
      if(nav) nav.classList.toggle('scrolled',scrollY>8);
      ticking=false;
    });
  }
  addEventListener('scroll',onScroll,{passive:true}); onScroll();
})();
