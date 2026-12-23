/* 2026-12-21 全站修复层：菜单收起 / Agent 气泡可关 / 链接文字兜底 */
(function(){
  function closeMenu(){var n=document.getElementById('nav'),b=document.getElementById('menuBtn');
    if(n)n.classList.remove('is-open'); if(b)b.setAttribute('aria-expanded','false');}
  window.addEventListener('hashchange',closeMenu);
  document.addEventListener('click',function(e){
    var a=e.target.closest&&e.target.closest('#nav a'); if(a)closeMenu();
    var bubble=e.target.closest&&e.target.closest('.ai-fab-bubble');
    if(bubble){bubble.classList.add('is-dismissed');try{localStorage.setItem('szh-agent-bubble','dismissed')}catch(_){}}
  });
  function apply(){
    try{if(localStorage.getItem('szh-agent-bubble')==='dismissed'){
      document.querySelectorAll('.ai-fab-bubble').forEach(function(el){el.classList.add('is-dismissed')});}}catch(_){}
    document.querySelectorAll('.ai-fab-bubble').forEach(function(el){
      el.setAttribute('title','点击关闭提示');el.setAttribute('role','button');});
    document.querySelectorAll('a').forEach(function(a){
      var t=(a.textContent||'').trim();
      if(t==='在线访问：'||t==='在线访问')a.textContent='在线访问工具箱 ↗';
      if(t==='查看源码（GitHub）：')a.textContent='查看源码（GitHub）↗';
    });
  }
  new MutationObserver(apply).observe(document.documentElement,{childList:true,subtree:true});
  document.addEventListener('DOMContentLoaded',apply); apply();
})();

/* v6.1.0 图片懒加载兜底 */
(function(){function lazy(){document.querySelectorAll('img:not([loading])').forEach(function(i){i.loading='lazy';i.decoding='async';});}
new MutationObserver(lazy).observe(document.documentElement,{childList:true,subtree:true});document.addEventListener('DOMContentLoaded',lazy);})();
