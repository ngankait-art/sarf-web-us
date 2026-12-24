/* Direction E hero card: finish picker, time-of-day finish, pointer shine. */
(function(){
  var card=document.querySelector('.stage .card'), stage=document.querySelector('.stage');
  if(!card||!stage) return;
  var names={gold:'Gold',rose:'Rose gold',onyx:'Onyx'};
  var btns=document.querySelectorAll('.finish-dots button'), label=document.getElementById('finish-name');
  var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function byTime(){var h=new Date().getHours();return (h>=6&&h<17)?'gold':(h>=17&&h<21)?'rose':'onyx';}
  function apply(choice){
    var f=choice==='auto'?byTime():choice;
    if(card.getAttribute('data-finish')!==f){
      card.setAttribute('data-finish',f);
      if(!reduce){card.classList.remove('swap');void card.offsetWidth;card.classList.add('swap');}
    }
    label.textContent=choice==='auto'?names[f]+', matched to your time':names[f];
    for(var i=0;i<btns.length;i++) btns[i].setAttribute('aria-pressed',btns[i].getAttribute('data-finish')===choice?'true':'false');
  }
  var current='gold';
  for(var i=0;i<btns.length;i++) btns[i].addEventListener('click',function(){current=this.getAttribute('data-finish');apply(current);});
  setInterval(function(){if(current==='auto')apply('auto');},60000);
  if(reduce) return;
  stage.addEventListener('pointermove',function(e){
    if(e.pointerType==='touch') return;
    var r=card.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
    card.style.setProperty('--mx',(x*100).toFixed(1)+'%');card.style.setProperty('--my',(y*100).toFixed(1)+'%');
    var cx=Math.max(-1,Math.min(1,x*2-1)),cy=Math.max(-1,Math.min(1,y*2-1));
    card.style.setProperty('--ry',(cx*8).toFixed(2)+'deg');card.style.setProperty('--rx',(-cy*6).toFixed(2)+'deg');
  });
  stage.addEventListener('pointerleave',function(){['--mx','--my','--rx','--ry'].forEach(function(p){card.style.removeProperty(p);});});
})();
