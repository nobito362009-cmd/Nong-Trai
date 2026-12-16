/* vit.js - Vịt trời bơi ao. Gắn ngay trước </body>:  <script src="vit.js?v=1"></script> */
(() => {
  const L = 'stroke="#4a2c17" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"';
  const BODY = 'M50 84C66 68 96 66 122 72C146 77 164 76 180 70C180 82 174 92 166 96C160 121 132 135 100 135C68 135 46 122 44 104C43 95 45 89 50 84Z';
  const HEAD = 'M47 90C44 76 50 66 42 58C30 57 24 49 25 39C26 24 37 15 52 15C68 15 77 27 74 43C72 55 68 62 77 79C69 91 56 94 47 90Z';
  const grad = (id, a, b, c) => `<linearGradient id="${id}" x1="0" y1="0" x2=".4" y2="1"><stop stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;

  function duck(female, swim) {
    const c = female ? {
      body: ['#d9ab72', '#a8743f', '#6f4724'], head: ['#d8b283', '#b38656', '#8a5f38'],
      wing: ['#b98a57', '#8b5e34', '#563519'], bill: '#f08c2e', tail: '#e9d5b5'
    } : {
      body: ['#f7f5ef', '#d5d3cd', '#9d9a94'], head: ['#3fbf6a', '#137a45', '#0a4233'],
      wing: ['#b4aca0', '#877e73', '#554d45'], bill: '#f7c325', tail: '#fbfaf6'
    };
    const legs = swim ? '' : `<path d="M88 130L85 150M114 130L117 150" stroke="#e8731a" stroke-width="7" stroke-linecap="round"/>
      <path d="M87 147L66 157Q73 155 77 161Q84 156 92 160L96 152ZM119 147L98 157Q105 155 109 161Q116 156 124 160L128 152Z" fill="#f98d25" ${L}/>`;

    const art = `${legs}
    <path d="M158 80L190 66Q188 86 162 98Z" fill="${c.tail}" ${L}/>
    <path d="${BODY}" fill="url(#b)" ${L}/>
    ${female
      ? `<path d="${BODY}" fill="url(#p)"/>`
      : `<path d="M58 78C84 68 112 72 140 80C158 82 170 78 178 72C170 90 156 90 132 86C106 80 82 80 58 78Z" fill="#6d655c" opacity=".8"/>
         <path d="M49 85Q62 79 80 85C74 101 74 117 76 131C56 124 44 114 44 102Q44 92 49 85Z" fill="url(#c)"/>
         <path d="M84 122q18 8 40 3M92 128q14 4 28 1M140 106q8-2 14-8" fill="none" stroke="#8d8a84" stroke-width="1.3" stroke-linecap="round"/>`}
    <path d="M82 89C98 76 134 79 170 90C152 106 130 117 104 115C88 113 79 102 82 89Z" fill="url(#w)" ${L}/>
    <path d="M116 105L153 94L144 104L120 113Z" fill="#3f55c4" stroke="#fff" stroke-width="2.2"/>
    <path d="M92 92q10-6 22-4M94 101q12-4 26-3M106 93q14-5 30-1M100 109q10 1 18-2M134 89q12 0 24 3" fill="none" stroke="#3b2a1c" stroke-opacity=".5" stroke-width="1.6" stroke-linecap="round"/>
    ${female ? '' : `<path d="M150 77C160 71 171 72 170 61C181 63 183 77 165 82Z" fill="#1f2933" ${L}/>`}
    <path d="${HEAD}" fill="url(#h)" ${L}/>
    ${female
      ? `<path d="M30 28C38 12 66 12 73 34C58 24 44 23 30 28ZM30 41Q50 33 73 40Q56 40 34 46Z" fill="#5a381d" opacity=".85"/>`
      : `<path d="M45 68Q60 76 73 65" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
         <path d="M45 22Q60 18 68 30" fill="none" stroke="#a7f3c4" stroke-opacity=".75" stroke-width="4" stroke-linecap="round"/>`}
    <path d="M28 36C19 37 16 43 8 45C2 47 3 53 11 53C20 54 27 51 33 48Q30 43 28 36Z" fill="${c.bill}" ${L}/>
    ${female ? '<path d="M27 39Q19 42 17 47Q25 47 30 45Z" fill="#6b3f1d" opacity=".75"/>' : ''}
    <path d="M8 49Q20 49 31 45" fill="none" stroke="#8a5a12" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M4 48Q8 46 9 50Q6 52 4 50Z" fill="#3b2a1c"/><ellipse cx="21" cy="43" rx="2.4" ry="1.2" fill="#5b3a10"/>
    <circle cx="43" cy="34" r="5" fill="#17120f"/><circle cx="41.4" cy="32.2" r="1.8" fill="#fff"/>
    <path d="M36 28Q43 24 50 29" fill="none" stroke="#2c1a0e" stroke-opacity=".6" stroke-width="1.8" stroke-linecap="round"/>`;

    const defs = `<defs>${grad('b', ...c.body)}${grad('h', ...c.head)}${grad('w', ...c.wing)}${grad('c', '#a8562a', '#7c3514', '#4f200c')}
      <pattern id="p" width="14" height="11" patternUnits="userSpaceOnUse"><path d="M2 3q4 6 8 0" fill="none" stroke="#4e2f16" stroke-opacity=".55" stroke-width="1.8" stroke-linecap="round"/></pattern>
      <clipPath id="s"><path d="M-5-5H205V119Q180 125 155 120T105 120T55 120T-5 120Z"/></clipPath></defs>`;

    const inner = swim
      ? `<ellipse cx="108" cy="123" rx="78" ry="11" fill="#14607a" opacity=".28"/>
         <g clip-path="url(#s)">${art}</g>
         <path d="M46 122q14 5 28 0t28 0t28 0t30-2" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>
         <path d="M62 133q18 5 36 0M112 135q18 4 38-2" fill="none" stroke="#e0f7ff" stroke-opacity=".8" stroke-width="2.5" stroke-linecap="round"/>`
      : art;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 196 ${swim ? 145 : 166}">${defs}${inner}</svg>`);
  }

  const SWIM = [duck(true, true), duck(false, true)];   // xen kẽ: vịt mái, vịt trống
  const STAND = duck(false, false);

  document.head.insertAdjacentHTML('beforeend', `<style>
    .duck-wrapper.vit{width:84px;height:62px;transition:left 4s ease-in-out,top 4s ease-in-out,transform 4s ease-in-out}
    .vit-flip{width:100%;height:100%;transition:transform .35s}
    .vit img{width:100%;height:100%;display:block;transform-origin:55% 85%;animation:vitBob 1.8s ease-in-out infinite alternate}
    .vit::after{content:'';position:absolute;left:5%;right:-5%;bottom:0;height:16px;border:2px solid rgba(255,255,255,.55);border-radius:50%;animation:vitWave 2s ease-out infinite;pointer-events:none}
    @keyframes vitBob{from{transform:translateY(0) rotate(-2deg)}to{transform:translateY(-3px) rotate(2deg)}}
    @keyframes vitWave{from{transform:scale(.7);opacity:.9}to{transform:scale(1.35);opacity:0}}
  </style>`);

  // Xa thì nhỏ, gần thì to và che con phía sau
  function place(w, x, y) {
    w.style.left = x + '%'; w.style.top = y + '%';
    w.style.zIndex = Math.round(y);
    w.style.transform = `translate(-50%,-50%) scale(${0.78 + (y - 45) / 25 * 0.34})`;
  }

  function swimAround(w) {
    const x = Math.random() * 56 + 22, y = Math.random() * 25 + 45;
    w.firstChild.style.transform = x < parseFloat(w.style.left) ? 'scaleX(1)' : 'scaleX(-1)';
    place(w, x, y);
    w.timer = setTimeout(() => swimAround(w), 4200 + Math.random() * 2500);
  }

  // Chỉ thêm/bớt vịt khi số lượng đổi, nên vịt không bị nhảy chỗ mỗi lần tải dữ liệu
  window.renderDucks = function () {
    const pond = document.getElementById('pond-center');
    if (!pond) return;
    const n = Math.min(10, Math.max(1, parseInt(userData.ducks) || 1));
    const list = [...pond.querySelectorAll('.duck-wrapper')];
    list.slice(n).forEach(w => { clearTimeout(w.timer); w.remove(); });
    for (let i = list.length; i < n; i++) {
      const w = document.createElement('div');
      w.className = 'duck-wrapper vit';
      w.innerHTML = `<div class="vit-flip"><img alt="Vịt" src="${SWIM[i % 2]}"></div>`;
      place(w, 30 + (i * 37) % 45, 48 + (i * 11) % 20);
      pond.appendChild(w);
      w.timer = setTimeout(() => swimAround(w), 500 + Math.random() * 2000);
    }
  };

  // Đổi luôn vịt ở màn hình tải và mục Nâng Cấp
  const swap = (sel, cls, css) => {
    const el = document.querySelector(sel);
    if (el) el.outerHTML = `<img alt="Vịt" src="${STAND}" class="${cls}" style="${css}">`;
  };
  swap('.splash-duck', 'splash-duck', 'object-fit:contain');
  swap('#view-upgrade svg', '', 'width:48px;height:45px;flex-shrink:0');
})();