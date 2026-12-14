// 名付け・姓名判断 鑑定ダッシュボード アプリケーション本体
function createDefaultLuckTable(){
  const good=new Set(BASE_GOOD_NUMBERS);
  const t={};
  for(let i=1;i<=81;i++){const g=good.has(i);t[i]={tora:g,biz:g,shiawase:g}}
  return t;
}

let luckTable=JSON.parse(localStorage.getItem('naming_luck_table_v1'))||createDefaultLuckTable();
if(!localStorage.getItem('naming_luck_sync_77_78_v1')){
  [77,78].forEach(n=>{if(luckTable[n]){luckTable[n].tora=true;luckTable[n].biz=true;luckTable[n].shiawase=true;}});
  localStorage.setItem('naming_luck_table_v1',JSON.stringify(luckTable));
  localStorage.setItem('naming_luck_sync_77_78_v1','1');
}

function initKanjiDB(){
  const v2=JSON.parse(localStorage.getItem('naming_kanji_db_v2'));
  if(v2&&Array.isArray(v2)&&v2.length>0)return v2;
  const v1=JSON.parse(localStorage.getItem('naming_kanji_db_v1'))||[];
  const baseMap=new Map(DEFAULT_KANJI_DB.map(k=>[k.char,k]));
  v1.forEach(k=>{if(!baseMap.has(k.char))baseMap.set(k.char,k)});
  const merged=Array.from(baseMap.values());
  localStorage.setItem('naming_kanji_db_v2',JSON.stringify(merged));
  return merged;
}

let kanjiDB=initKanjiDB();
let savedCandidates=JSON.parse(localStorage.getItem('naming_saved_list_v1'))||[];
let currentSelectedPattern=null;
let pickedKanji=[];
let favoriteKanji=JSON.parse(localStorage.getItem('naming_fav_kanji_v1'))||[];
let favEditMode=false;
let favDeleteSelected=new Set();
let currentPatternResults=[];
let currentPatternFilterState={mode:'strict',filterNg:true,filterSym:false};
let displayedPatternCount=0;
const PATTERN_PAGE_STEP=200;
let netStrokeMap=JSON.parse(localStorage.getItem('naming_net_strokes_v1'))||null;
let netKanjiDetailCache=JSON.parse(localStorage.getItem('naming_net_details_v1'))||{};
let netLoadingProgress='';
let isNetLoading=false;
let currentKanjiFilterState={mode:'strict',filterNg:true,filterSym:false};
let autoFillTimer=null;

function getStrokeInfo(num,gender){
  const n=(num>81)?((num-1)%80)+1:num;
  const d=STROKE_MEANINGS[n];
  if(!d)return{name:'',rank:'',note:'',isSuper:false,isGreat:false};
  const name=d[0];
  let rank=d[1];
  let note='';
  if(d[2]==='gg'){
    if(gender==='girl'){rank='大吉';note='良妻賢母';}
    else if(gender==='none'){note='女性大吉';}
  }else if(d[2]==='gw'){
    if(gender==='girl'){note='※女性大凶';}
    else if(gender==='none'){note='※女性注意';}
  }
  return{name,rank,note,isSuper:rank==='最大吉',isGreat:rank==='大吉'};
}

function getEffectiveRank(num,sites,gender){
  if(num<1||num>81)return'大凶';
  const info=getStrokeInfo(num,gender);
  if(isGoodStroke(num,sites,gender)){
    if(info.rank==='最大吉')return'最大吉';
    if(info.rank==='大吉')return'大吉';
    return'吉';
  }
  if(gender==='girl'&&GIRL_AVOID.has(num))return'大凶';
  if(info.rank==='最大凶')return'最大凶';
  if(info.rank==='大凶')return'大凶';
  return'凶';
}

function formatStrokeLabel(num,gender,extraTag){
  const info=getStrokeInfo(num,gender);
  if(!info.name)return`${num}画`;
  const parts=[info.name,info.rank];
  if(info.note)parts.push(info.note);
  if(extraTag)parts.push(extraTag);
  return`${num}画【${parts.join('・')}】`;
}

function fmtCell(num,gender,bold,rankOverride,isKake){
  const info=getStrokeInfo(num,gender);
  const rank=rankOverride||info.rank;
  const main=bold?`<strong>${num}画</strong>`:`${num}画`;
  if(rank==='凶'||isKake){
    return`${main}<span style="display:inline-block;margin-top:2px;padding:1px 4px;border-radius:4px;font-size:.62rem;line-height:1.15;background:#fef3c7;color:#b45309;font-weight:700;">${info.name}・凶${isKake?'(欠け)':''}</span>`;
  }
  if(rank==='大凶'||rank==='最大凶'){
    return`${main}<span style="display:inline-block;margin-top:2px;padding:1px 4px;border-radius:4px;font-size:.62rem;line-height:1.15;background:#fee2e2;color:#dc2626;font-weight:700;">${info.name}・${rank}</span>`;
  }
  const color=(rank==='最大吉')?'#b91c1c':((rank==='大吉')?'var(--primary)':'var(--muted)');
  const weight=(rank==='最大吉')?'700':'500';
  return`${main}<span style="display:block;font-size:.63rem;line-height:1.15;color:${color};font-weight:${weight};">${info.name}・${rank}</span>`;
}

function copyTextToClipboard(text,onSuccess){
  const fallback=()=>{
    const ta=document.createElement('textarea');
    ta.value=text;
    ta.setAttribute('readonly','');
    ta.style.cssText='position:fixed;top:-9999px;left:-9999px;opacity:0;';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try{ta.setSelectionRange(0,text.length);}catch(e){}
    let ok=false;
    try{ok=document.execCommand('copy');}catch(e){}
    document.body.removeChild(ta);
    if(ok){if(onSuccess)onSuccess();}
    else{prompt('自動コピーできなかったため、下のテキストをコピーしてください：',text);}
  };
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(()=>{
      if(onSuccess)onSuccess();
    }).catch(fallback);
  }else{
    fallback();
  }
}

/* ===== お気に入り漢字機能 ===== */
function isFavKanji(ch){
  return favoriteKanji.includes(ch);
}
function saveFavoriteKanji(){
  localStorage.setItem('naming_fav_kanji_v1',JSON.stringify(favoriteKanji));
}
function toggleFavoriteKanji(ch){
  const idx=favoriteKanji.indexOf(ch);
  if(idx>=0){
    favoriteKanji.splice(idx,1);
    favDeleteSelected.delete(ch);
  }else{
    favoriteKanji.unshift(ch);
  }
  saveFavoriteKanji();
  refreshAllFavHighlights();
  renderFavManagerList();
  updateBackupStatus();
}
function sortWithFavFirst(list){
  return list.slice().sort((a,b)=>{
    const fa=isFavKanji(a.char)?1:0;
    const fb=isFavKanji(b.char)?1:0;
    return fb-fa;
  });
}
function ensureFavUI(){
  const colsWrap=document.getElementById('kanjiColumns');
  if(!colsWrap||document.getElementById('favToolbar'))return;
  const bar=document.createElement('div');
  bar.id='favToolbar';
  bar.className='fav-toolbar';
  bar.innerHTML=`
    <button type="button" id="favModeBtn" class="fav-mode-btn" onclick="toggleFavEditMode()">☆ お気に入り登録／解除モード：OFF</button>
    <button type="button" id="favManageBtn" class="fav-sub-btn" onclick="toggleFavManagerPanel()">★ お気に入り管理（0字）</button>
    <div id="favModeHint" class="fav-mode-hint">通常モード：漢字をタップすると名前候補に選択（★ゴールド表示＝お気に入り登録済み）</div>
  `;
  const panel=document.createElement('div');
  panel.id='favManagerPanel';
  panel.className='fav-manager-panel';
  panel.innerHTML=`
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
      <strong style="font-size:.82rem;color:#92400e;">★ 登録済みお気に入り漢字（タップで解除対象を選択）</strong>
      <button type="button" class="fav-sub-btn" style="padding:3px 8px;font-size:.72rem;" onclick="toggleFavManagerPanel(false)">閉じる</button>
    </div>
    <div id="favMgrList" class="fav-mgr-list"></div>
    <div class="fav-mgr-actions">
      <button type="button" id="favRemoveSelBtn" class="fav-danger-btn" onclick="removeSelectedFavorites()" disabled>選択した0字を解除</button>
      <button type="button" id="favClearSelBtn" class="fav-sub-btn" onclick="clearFavDeleteSelection()" style="display:none;">選択クリア</button>
      <button type="button" id="favClearAllBtn" class="fav-outline-danger" onclick="clearAllFavorites()">すべて一括解除</button>
    </div>
  `;
  colsWrap.parentElement.insertBefore(bar,colsWrap);
  colsWrap.parentElement.insertBefore(panel,colsWrap);
  renderFavManagerList();
}
function toggleFavEditMode(forceState){
  favEditMode=(typeof forceState==='boolean')?forceState:!favEditMode;
  const btn=document.getElementById('favModeBtn');
  const hint=document.getElementById('favModeHint');
  const cols=document.getElementById('kanjiColumns');
  if(btn){
    btn.classList.toggle('active',favEditMode);
    btn.textContent=favEditMode?'★ お気に入り登録／解除モード：ON（タップで切替）':'☆ お気に入り登録／解除モード：OFF';
  }
  if(hint){
    hint.textContent=favEditMode
      ?'【お気に入り編集中】下の漢字をタップするたびに登録／解除が切り替わります。終わったら上のボタンでOFFに戻してください。'
      :'通常モード：漢字をタップすると名前候補に選択（★ゴールド表示＝お気に入り登録済み）';
  }
  if(cols)cols.classList.toggle('fav-edit-active',favEditMode);
}
function toggleFavManagerPanel(forceOpen){
  const panel=document.getElementById('favManagerPanel');
  if(!panel)return;
  const next=(typeof forceOpen==='boolean')?forceOpen:!panel.classList.contains('open');
  panel.classList.toggle('open',next);
  if(next)renderFavManagerList();
}
function refreshAllFavHighlights(){
  document.querySelectorAll('#kanjiColumns .kanji-chip').forEach(chip=>{
    const ch=chip.dataset.char;
    if(ch)chip.classList.toggle('is-fav',isFavKanji(ch));
  });
  const mBtn=document.getElementById('favManageBtn');
  if(mBtn)mBtn.textContent=`★ お気に入り管理（${favoriteKanji.length}字）`;
}
function renderFavManagerList(){
  const mBtn=document.getElementById('favManageBtn');
  if(mBtn)mBtn.textContent=`★ お気に入り管理（${favoriteKanji.length}字）`;
  const listEl=document.getElementById('favMgrList');
  const remBtn=document.getElementById('favRemoveSelBtn');
  const clrSelBtn=document.getElementById('favClearSelBtn');
  const allBtn=document.getElementById('favClearAllBtn');
  if(!listEl)return;
  Array.from(favDeleteSelected).forEach(ch=>{if(!favoriteKanji.includes(ch))favDeleteSelected.delete(ch);});
  listEl.innerHTML='';
  if(favoriteKanji.length===0){
    listEl.innerHTML='<div style="font-size:.76rem;color:var(--muted);padding:4px 0;">まだお気に入り登録された漢字はありません。「お気に入り登録／解除モード」をONにして一覧からタップすると登録できます。</div>';
  }else{
    favoriteKanji.forEach(ch=>{
      const chip=document.createElement('span');
      const isSel=favDeleteSelected.has(ch);
      chip.className='fav-mgr-chip'+(isSel?' del-sel':'');
      const kInfo=kanjiDB.find(k=>k.char===ch);
      const oldS=kInfo?kInfo.oldS:(netStrokeMap&&netStrokeMap[ch]?getOldStrokeOf(ch,netStrokeMap[ch]):'');
      const strokeTxt=oldS?`<span style="font-size:.66rem;font-weight:600;opacity:.8;">${oldS}画</span>`:'';
      chip.innerHTML=`<span>${isSel?'✕':'★'}</span><span>${ch}</span>${strokeTxt}`;
      chip.onclick=()=>{
        if(favDeleteSelected.has(ch))favDeleteSelected.delete(ch);
        else favDeleteSelected.add(ch);
        renderFavManagerList();
      };
      listEl.appendChild(chip);
    });
  }
  const selCnt=favDeleteSelected.size;
  if(remBtn){
    remBtn.disabled=(selCnt===0);
    remBtn.textContent=`選択した${selCnt}字を解除`;
  }
  if(clrSelBtn)clrSelBtn.style.display=(selCnt>0)?'inline-block':'none';
  if(allBtn)allBtn.disabled=(favoriteKanji.length===0);
}
function clearFavDeleteSelection(){
  favDeleteSelected.clear();
  renderFavManagerList();
}
function removeSelectedFavorites(){
  const cnt=favDeleteSelected.size;
  if(cnt===0)return;
  if(!confirm(`選択した ${cnt}字 をお気に入りから解除しますか？`))return;
  favoriteKanji=favoriteKanji.filter(ch=>!favDeleteSelected.has(ch));
  favDeleteSelected.clear();
  saveFavoriteKanji();
  refreshAllFavHighlights();
  renderFavManagerList();
  updateBackupStatus();
}
function clearAllFavorites(){
  if(favoriteKanji.length===0)return;
  if(!confirm(`お気に入り登録している全 ${favoriteKanji.length}字 を一括解除しますか？`))return;
  favoriteKanji=[];
  favDeleteSelected.clear();
  saveFavoriteKanji();
  refreshAllFavHighlights();
  renderFavManagerList();
  updateBackupStatus();
}

/* ===== 画数パターン一括コピー（バリエーション対応） ===== */
function filterPatternsByCriteria(lenFilter,rankFilter){
  return currentPatternResults.filter(item=>{
    if(lenFilter==='2'&&item.len!==2)return false;
    if(lenFilter==='3'&&item.len!==3)return false;
    if(rankFilter==='star3'&&item.score<100)return false;
    if(rankFilter==='star2plus'&&item.score<80)return false;
    if(rankFilter==='star2'&&(item.score<80||item.score>=100))return false;
    if(rankFilter==='star1'&&item.score>=80)return false;
    return true;
  });
}
function ensurePatternCopyUI(){
  if(document.getElementById('patternCopyBar'))return;
  const tbody=document.getElementById('patternTableBody');
  if(!tbody)return;
  const tbl=tbody.closest('table');
  if(!tbl)return;
  const anchor=(tbl.parentElement&&!tbl.parentElement.classList.contains('card'))?tbl.parentElement:tbl;
  const bar=document.createElement('div');
  bar.id='patternCopyBar';
  bar.className='pattern-copy-bar';
  bar.innerHTML=`
    <div class="pattern-copy-row">
      <button type="button" id="btnCopyAllPatterns" class="pattern-copy-btn" onclick="copyPatternStrokes('all')">📋 全件コピー</button>
      <button type="button" id="btnCopyLen2Patterns" class="pattern-copy-btn len" onclick="copyPatternStrokes('len2')" style="display:none;">2文字名のみ</button>
      <button type="button" id="btnCopyLen3Patterns" class="pattern-copy-btn len" onclick="copyPatternStrokes('len3')" style="display:none;">3文字名のみ</button>
      <button type="button" id="btnCopyTop50Patterns" class="pattern-copy-btn sub" onclick="copyPatternStrokes('top50')" style="display:none;">上位50件</button>
    </div>
    <div class="pattern-copy-row" id="patternCopyRankRow">
      <button type="button" id="btnCopyStar3Patterns" class="pattern-copy-btn sub" onclick="copyPatternStrokes('star3')" style="display:none;">★★★のみ</button>
      <button type="button" id="btnCopyStar2PlusPatterns" class="pattern-copy-btn sub" onclick="copyPatternStrokes('star2plus')" style="display:none;">★★以上</button>
      <button type="button" id="btnCopyStar2Patterns" class="pattern-copy-btn sub" onclick="copyPatternStrokes('star2')" style="display:none;">★★のみ</button>
      <button type="button" id="btnCopyStar1Patterns" class="pattern-copy-btn sub" onclick="copyPatternStrokes('star1')" style="display:none;">★のみ</button>
    </div>
    <div class="pattern-copy-combo">
      <span>組合せ：</span>
      <select id="copyComboLen" class="pattern-copy-select" onchange="updateCustomCopyPreview()">
        <option value="all">全文字数</option>
        <option value="2">2文字名のみ</option>
        <option value="3">3文字名のみ</option>
      </select>
      <span>×</span>
      <select id="copyComboRank" class="pattern-copy-select" onchange="updateCustomCopyPreview()">
        <option value="all">全ランク</option>
        <option value="star3">★★★のみ</option>
        <option value="star2plus">★★以上</option>
        <option value="star2">★★のみ</option>
        <option value="star1">★のみ</option>
      </select>
      <button type="button" id="btnCopyComboPatterns" class="pattern-copy-btn sub" onclick="copyCustomPatternStrokes()">コピー（0件）</button>
    </div>
    <div id="patternCopyStatus" class="pattern-copy-status">「9-12 / 6-2-9」の改行区切り形式でコピーします（一括照合へそのまま貼り付け可能）</div>
  `;
  anchor.parentElement.insertBefore(bar,anchor);
}
function updateCustomCopyPreview(){
  const lenSel=document.getElementById('copyComboLen');
  const rankSel=document.getElementById('copyComboRank');
  const btn=document.getElementById('btnCopyComboPatterns');
  if(!lenSel||!rankSel||!btn)return;
  const cnt=filterPatternsByCriteria(lenSel.value,rankSel.value).length;
  btn.textContent=`📋 コピー（${cnt}件）`;
  btn.disabled=(cnt===0);
}
function updatePatternCopyUI(){
  ensurePatternCopyUI();
  const bar=document.getElementById('patternCopyBar');
  const allBtn=document.getElementById('btnCopyAllPatterns');
  const len2Btn=document.getElementById('btnCopyLen2Patterns');
  const len3Btn=document.getElementById('btnCopyLen3Patterns');
  const top50Btn=document.getElementById('btnCopyTop50Patterns');
  const rankRow=document.getElementById('patternCopyRankRow');
  const s3Btn=document.getElementById('btnCopyStar3Patterns');
  const s2pBtn=document.getElementById('btnCopyStar2PlusPatterns');
  const s2Btn=document.getElementById('btnCopyStar2Patterns');
  const s1Btn=document.getElementById('btnCopyStar1Patterns');
  const statusEl=document.getElementById('patternCopyStatus');
  if(!bar)return;
  const total=currentPatternResults.length;
  if(total===0){
    bar.style.display='none';
    return;
  }
  bar.style.display='flex';
  const len2Cnt=filterPatternsByCriteria('2','all').length;
  const len3Cnt=filterPatternsByCriteria('3','all').length;
  const s3Cnt=filterPatternsByCriteria('all','star3').length;
  const s2pCnt=filterPatternsByCriteria('all','star2plus').length;
  const s2Cnt=filterPatternsByCriteria('all','star2').length;
  const s1Cnt=filterPatternsByCriteria('all','star1').length;
  if(allBtn)allBtn.textContent=`📋 全件（${total}件）`;
  if(len2Btn){
    len2Btn.style.display=(len2Cnt>0)?'inline-block':'none';
    len2Btn.textContent=`2文字名のみ（${len2Cnt}件）`;
  }
  if(len3Btn){
    len3Btn.style.display=(len3Cnt>0)?'inline-block':'none';
    len3Btn.textContent=`3文字名のみ（${len3Cnt}件）`;
  }
  if(top50Btn){
    top50Btn.style.display=(total>50)?'inline-block':'none';
  }
  let hasRankBtn=false;
  if(s3Btn){
    s3Btn.style.display=(s3Cnt>0)?'inline-block':'none';
    s3Btn.textContent=`★★★のみ（${s3Cnt}件）`;
    if(s3Cnt>0)hasRankBtn=true;
  }
  if(s2pBtn){
    const showS2p=(s3Cnt>0&&s2Cnt>0);
    s2pBtn.style.display=showS2p?'inline-block':'none';
    s2pBtn.textContent=`★★以上（${s2pCnt}件）`;
    if(showS2p)hasRankBtn=true;
  }
  if(s2Btn){
    s2Btn.style.display=(s2Cnt>0)?'inline-block':'none';
    s2Btn.textContent=`★★のみ（${s2Cnt}件）`;
    if(s2Cnt>0)hasRankBtn=true;
  }
  if(s1Btn){
    s1Btn.style.display=(s1Cnt>0)?'inline-block':'none';
    s1Btn.textContent=`★のみ（${s1Cnt}件）`;
    if(s1Cnt>0)hasRankBtn=true;
  }
  if(rankRow)rankRow.style.display=hasRankBtn?'flex':'none';
  updateCustomCopyPreview();
  if(statusEl){
    statusEl.style.color='var(--muted)';
    statusEl.textContent='「9-12 / 6-2-9」の改行区切り形式でコピーします（一括照合へそのまま貼り付け可能）';
  }
}
function execCopyPatternList(list,label){
  if(!list.length)return;
  const text=list.map(item=>item.strokes.join('-')).join('\n');
  copyTextToClipboard(text,()=>{
    const statusEl=document.getElementById('patternCopyStatus');
    if(statusEl){
      statusEl.style.color='#15803d';
      statusEl.textContent=`✅ ${label}（${list.length}件）をコピーしました！一括照合の枠にそのまま貼り付けて使えます。`;
    }
  });
}
function copyPatternStrokes(scope){
  if(!currentPatternResults.length)return;
  const map={
    all:[currentPatternResults,'全件'],
    len2:[filterPatternsByCriteria('2','all'),'2文字名のみ'],
    len3:[filterPatternsByCriteria('3','all'),'3文字名のみ'],
    star3:[filterPatternsByCriteria('all','star3'),'★★★のみ'],
    star2plus:[filterPatternsByCriteria('all','star2plus'),'★★以上'],
    star2:[filterPatternsByCriteria('all','star2'),'★★のみ'],
    star1:[filterPatternsByCriteria('all','star1'),'★のみ'],
    top50:[currentPatternResults.slice(0,50),'上位50件']
  };
  const target=map[scope];
  if(!target)return;
  execCopyPatternList(target[0],target[1]);
}
function copyCustomPatternStrokes(){
  const lenSel=document.getElementById('copyComboLen');
  const rankSel=document.getElementById('copyComboRank');
  if(!lenSel||!rankSel)return;
  const list=filterPatternsByCriteria(lenSel.value,rankSel.value);
  if(!list.length)return;
  const lenTxt=lenSel.options[lenSel.selectedIndex].text;
  const rankTxt=rankSel.options[rankSel.selectedIndex].text;
  execCopyPatternList(list,`${lenTxt} × ${rankTxt}`);
}

/* ===== 全件表示・ページング ===== */
function ensurePatternLoadMoreUI(){
  if(document.getElementById('patternLoadMoreWrap'))return;
  const tbody=document.getElementById('patternTableBody');
  if(!tbody)return;
  const tbl=tbody.closest('table');
  if(!tbl)return;
  const anchor=(tbl.parentElement&&!tbl.parentElement.classList.contains('card'))?tbl.parentElement:tbl;
  const wrap=document.createElement('div');
  wrap.id='patternLoadMoreWrap';
  wrap.className='pattern-more-wrap';
  wrap.innerHTML=`
    <button type="button" id="btnLoadMorePatterns" class="btn btn-outline" style="font-weight:700;" onclick="loadMorePatternRows()">＋ 次の200件を表示</button>
    <button type="button" id="btnShowAllPatterns" class="btn btn-accent" style="font-weight:700;" onclick="showAllPatternRows()">📋 残りすべてを表示</button>
  `;
  anchor.parentElement.insertBefore(wrap,anchor.nextSibling);
}
function updatePatternLoadMoreUI(){
  ensurePatternLoadMoreUI();
  const badge=document.getElementById('patternCountBadge');
  const wrap=document.getElementById('patternLoadMoreWrap');
  const moreBtn=document.getElementById('btnLoadMorePatterns');
  const allBtn=document.getElementById('btnShowAllPatterns');
  const total=currentPatternResults.length;
  const shown=displayedPatternCount;
  const remain=total-shown;
  if(badge){
    if(total===0)badge.textContent='0件';
    else badge.textContent=(remain>0)?`表示 ${shown}件 / 全 ${total}件`:`全 ${total}件`;
  }
  if(!wrap)return;
  if(remain<=0){
    wrap.style.display='none';
    return;
  }
  wrap.style.display='flex';
  const nextStep=Math.min(PATTERN_PAGE_STEP,remain);
  if(moreBtn)moreBtn.textContent=`＋ 次の${nextStep}件を表示（残り${remain}件）`;
  if(allBtn)allBtn.textContent=`📋 残りすべてを表示（全${total}件）`;
}
function appendPatternRows(count,selectFirst){
  const tbody=document.getElementById('patternTableBody');
  if(!tbody)return;
  const{mode,filterNg,filterSym}=currentPatternFilterState;
  const start=displayedPatternCount;
  const end=Math.min(start+count,currentPatternResults.length);
  const frag=document.createDocumentFragment();
  let firstTr=null;
  for(let i=start;i<end;i++){
    const item=currentPatternResults[i];
    const tr=document.createElement('tr');
    const g=item.gender||'none';
    const sb=item.sansai.isGood?`<span class="badge badge-good">${item.sansai.combo} (${item.sansai.rank})</span>`:`<span class="badge badge-warn" style="color:var(--danger);background:#fee2e2;">${item.sansai.combo} (${item.sansai.rank})</span>`;
    let rankBadge=`<span class="badge badge-neutral">★ ${item.len}字</span>`;
    if(item.score>=100)rankBadge=`<span class="badge badge-good">★★★ ${item.len}字</span>`;
    else if(item.score>=80)rankBadge=`<span class="badge badge-warn">★★ ${item.len}字</span>`;
    tr.innerHTML=`<td>${rankBadge}<span style="display:block;font-size:.66rem;color:var(--muted);font-weight:700;margin-top:2px;">${item.score}点</span></td><td><strong>${item.strokes.join('画＋')}画</strong></td><td>${fmtCell(item.jinkaku,g,false,item.jinRank,false)}</td><td>${fmtCell(item.chikaku,g,false,item.chiRank,false)}</td><td>${fmtCell(item.gaikaku,g,false,item.gaiRank,item.gaikakuIsKake)}</td><td>${fmtCell(item.soukaku,g,true,item.souRank,false)}</td><td>${sb}</td>`;
    tr.onclick=()=>{
      document.querySelectorAll('#patternTableBody tr').forEach(r=>r.classList.remove('selected'));
      tr.classList.add('selected');
      selectPatternForKanji(item,mode,filterNg,filterSym);
    };
    if(i===0)firstTr=tr;
    frag.appendChild(tr);
  }
  tbody.appendChild(frag);
  displayedPatternCount=end;
  updatePatternLoadMoreUI();
  if(selectFirst&&firstTr)firstTr.click();
}
function loadMorePatternRows(){
  appendPatternRows(PATTERN_PAGE_STEP,false);
}
function showAllPatternRows(){
  const remain=currentPatternResults.length-displayedPatternCount;
  if(remain<=0)return;
  if(remain>5000&&!confirm(`残り ${remain}件 を一括表示します。件数が多いため表示に少し時間がかかる場合がありますが続けますか？`))return;
  appendPatternRows(remain,false);
}

/* ===== ネット漢字辞書 ===== */
async function ensureNetKanjiIndex(){
  if(netStrokeMap||isNetLoading)return;
  isNetLoading=true;
  netLoadingProgress='ネット漢字辞書（旧字体ベース 約3,000字）を読み込み中...';
  updateNetBlocks();
  try{
    const[r1,r2]=await Promise.all([
      fetch('https://kanjiapi.dev/v1/kanji/joyo'),
      fetch('https://kanjiapi.dev/v1/kanji/jinmeiyo')
    ]);
    if(!r1.ok||!r2.ok)throw new Error('list fetch failed');
    const l1=await r1.json();
    const l2=await r2.json();
    const allChars=Array.from(new Set([...l1,...l2]));
    const tempMap={};
    const batchSize=30;
    for(let i=0;i<allChars.length;i+=batchSize){
      const batch=allChars.slice(i,i+batchSize);
      await Promise.all(batch.map(async ch=>{
        try{
          const res=await fetch(`https://kanjiapi.dev/v1/kanji/${encodeURIComponent(ch)}`);
          if(res.ok){
            const d=await res.json();
            if(d&&d.stroke_count)tempMap[ch]=d.stroke_count;
          }
        }catch(e){}
      }));
      netStrokeMap=Object.assign({},tempMap);
      const pct=Math.min(100,Math.round(((i+batch.length)/allChars.length)*100));
      netLoadingProgress=`ネット漢字辞書を取得中...（${pct}%）`;
      updateNetBlocks();
    }
    localStorage.setItem('naming_net_strokes_v1',JSON.stringify(netStrokeMap));
    netLoadingProgress='';
  }catch(e){
    netLoadingProgress='ネット辞書の取得をスキップしました（厳選辞書を表示中）';
  }finally{
    isNetLoading=false;
    updateNetBlocks();
  }
}
function getOldStrokeOf(ch,newS){
  if(OLD_STROKE_MAP[ch])return OLD_STROKE_MAP[ch];
  if(SURNAME_DICT[ch])return SURNAME_DICT[ch][1];
  return newS;
}
function getNetKanjiForStroke(stroke,mode,filterNg,filterSym){
  if(!netStrokeMap)return[];
  const existingSet=new Set(kanjiDB.map(k=>k.char));
  const list=[];
  for(const[ch,newS]of Object.entries(netStrokeMap)){
    if(existingSet.has(ch))continue;
    if(filterNg&&BASIC_NG_SET.has(ch))continue;
    const isSym=SYMMETRIC_SET.has(ch);
    if(filterSym&&!isSym)continue;
    const oldS=getOldStrokeOf(ch,newS);
    const match=(mode==='strict')?(newS===stroke&&oldS===stroke):(oldS===stroke);
    if(match){
      list.push({char:ch,newS,oldS,sym:isSym,ng:BASIC_NG_SET.has(ch),read:'',meaning:'',isNet:true});
    }
  }
  return list;
}
async function fetchNetKanjiDetail(kObj){
  if(netKanjiDetailCache[kObj.char]){
    const c=netKanjiDetailCache[kObj.char];
    kObj.read=c.read;
    kObj.meaning=c.meaning;
    return kObj;
  }
  try{
    const res=await fetch(`https://kanjiapi.dev/v1/kanji/${encodeURIComponent(kObj.char)}`);
    if(res.ok){
      const data=await res.json();
      const kuns=(data.kun_readings||[]).slice(0,3).map(r=>r.split('.')[0]);
      const names=(data.name_readings||[]).slice(0,3);
      const ons=(data.on_readings||[]).slice(0,2).map(r=>r.replace(/[ァ-ン]/g,s=>String.fromCharCode(s.charCodeAt(0)-0x60)));
      const reads=Array.from(new Set([...kuns,...names,...ons])).filter(Boolean).join('・')||'人名用漢字';
      const meaning=translateMeaningHints(data.meanings);
      kObj.read=reads;
      kObj.meaning=meaning;
      netKanjiDetailCache[kObj.char]={read:reads,meaning};
      localStorage.setItem('naming_net_details_v1',JSON.stringify(netKanjiDetailCache));
    }
  }catch(e){
    kObj.read='人名用・常用漢字';
    kObj.meaning='良い意味・希望';
  }
  return kObj;
}
function translateMeaningHints(engList){
  if(!engList||engList.length===0)return'健やかな成長・良い意味';
  const matched=[];
  const joined=engList.join(' ').toLowerCase();
  for(const[key,jp]of Object.entries(MEANING_HINTS)){
    if(joined.includes(key)&&!matched.includes(jp))matched.push(jp);
    if(matched.length>=2)break;
  }
  return matched.length>0?matched.join('・'):'健やかな成長・豊かな魅力';
}

/* ===== 初期UI・設定・バックアップ ===== */
function ensureMaxStrokeDefault(){
  const el=document.getElementById('maxStroke');
  if(el){
    el.max='35';
    el.value='30';
  }
}
function ensureSansaiDefault(){
  const el=document.getElementById('filterSansai');
  if(el)el.checked=true;
}
function ensureExtraLuckUI(){
  if(document.getElementById('filterShigotoKatei'))return;
  const genderSelect=document.getElementById('genderSelect');
  if(!genderSelect)return;
  const targetWrap=genderSelect.parentElement;
  if(!targetWrap)return;
  const box=document.createElement('div');
  box.style.marginTop='10px';
  box.innerHTML=`
    <label class="section-label" style="margin-top:0;">⑤ 仕事運（社会運）・家庭運の判定</label>
    <label class="option-item">
      <input type="checkbox" id="filterShigotoKatei">
      <div>
        <strong>仕事運（社会運）・家庭運も「吉以上」に限定</strong>
        <span class="option-desc">オフ時は凶・大凶もマイナス評価で順位づけし、プレビューと鑑定書に表示します</span>
      </div>
    </label>
  `;
  targetWrap.parentElement.insertBefore(box,targetWrap.nextSibling);
}
function ensureAutoFillUI(){
  const input=document.getElementById('addKChar');
  if(!input||input.dataset.autoBound)return;
  input.dataset.autoBound='1';
  const status=document.createElement('div');
  status.id='addKAutoStatus';
  status.style.cssText='font-size:.75rem;color:var(--primary);margin-top:6px;min-height:1.2em;font-weight:600;';
  input.closest('.card').insertBefore(status,input.closest('.row-2').nextSibling);
  input.addEventListener('input',onAddKanjiInput);
}
function ensureBackupUI(){
  if(document.getElementById('backupCard'))return;
  const leftCol=document.querySelector('#tab-settings .grid-layout > div:first-child');
  if(!leftCol)return;
  const card=document.createElement('div');
  card.id='backupCard';
  card.className='card';
  card.innerHTML=`
    <h2 class="card-title"><span>データのバックアップ・復元</span><span id="backupSummaryBadge" class="badge badge-neutral"></span></h2>
    <p style="font-size:.78rem;color:var(--muted);margin:0 0 10px 0;">追加した漢字辞書・お気に入り漢字・吉数判定の変更・提案リストをテキスト形式でコピー保管し、いつでも復元できます。</p>
    <div style="margin-bottom:8px;"><button class="btn btn-accent" style="width:100%;" onclick="exportBackupData()">📋 バックアップデータをコピー</button></div>
    <textarea id="backupTextArea" rows="4" placeholder="「バックアップデータをコピー」を押すとここにデータが出力されます。復元するときは保管しておいたデータをここに貼り付けて下のボタンを押してください。" style="font-size:.75rem;"></textarea>
    <div style="margin-top:8px;"><button class="btn btn-outline" style="width:100%;font-weight:700;" onclick="importBackupData()">📥 貼り付けたデータから復元する</button></div>
  `;
  leftCol.appendChild(card);
  updateBackupStatus();
}
function updateBackupStatus(){
  const badge=document.getElementById('backupSummaryBadge');
  if(badge)badge.textContent=`辞書 ${kanjiDB.length}字 / ★${favoriteKanji.length}字 / 提案 ${savedCandidates.length}件`;
}
function exportBackupData(){
  const ta=document.getElementById('backupTextArea');
  if(!ta)return;
  const payload={
    app:'naming-dashboard',
    version:2,
    exportedAt:new Date().toISOString(),
    kanjiDB,
    luckTable,
    savedCandidates,
    favoriteKanji
  };
  const json=JSON.stringify(payload);
  ta.value=json;
  copyTextToClipboard(json,()=>{
    alert('バックアップデータをコピーしました！iPhoneの「メモ」アプリなどに貼り付けて保管してください。');
  });
}
function importBackupData(){
  const ta=document.getElementById('backupTextArea');
  if(!ta)return;
  const raw=ta.value.trim();
  if(!raw){
    alert('上の枠にバックアップデータを貼り付けてから押してください。');
    return;
  }
  let parsed=null;
  try{
    parsed=JSON.parse(raw);
  }catch(e){
    alert('データの形式が正しくありません。コピーした文字列の最初（{）から最後（}）まで欠けずに貼り付けられているか確認してください。');
    return;
  }
  if(!parsed||(!Array.isArray(parsed.kanjiDB)&&!parsed.luckTable&&!Array.isArray(parsed.savedCandidates)&&!Array.isArray(parsed.favoriteKanji))){
    alert('このバックアップデータは読み込めませんでした。');
    return;
  }
  if(!confirm('現在の漢字辞書・お気に入り・吉数設定・提案リストをバックアップデータの内容で上書き復元しますか？'))return;
  if(Array.isArray(parsed.kanjiDB)&&parsed.kanjiDB.length>0){
    kanjiDB=parsed.kanjiDB;
    localStorage.setItem('naming_kanji_db_v2',JSON.stringify(kanjiDB));
  }
  if(parsed.luckTable&&typeof parsed.luckTable==='object'){
    luckTable=parsed.luckTable;
    localStorage.setItem('naming_luck_table_v1',JSON.stringify(luckTable));
  }
  if(Array.isArray(parsed.savedCandidates)){
    savedCandidates=parsed.savedCandidates;
    localStorage.setItem('naming_saved_list_v1',JSON.stringify(savedCandidates));
  }
  if(Array.isArray(parsed.favoriteKanji)){
    favoriteKanji=Array.from(new Set(parsed.favoriteKanji));
    saveFavoriteKanji();
  }
  renderLuckGrid();
  refreshSavedReport();
  refreshAllFavHighlights();
  renderFavManagerList();
  updateBackupStatus();
  alert(`復元が完了しました！（漢字辞書：${kanjiDB.length}字 / お気に入り：${favoriteKanji.length}字 / 提案リスト：${savedCandidates.length}件）`);
}
function onAddKanjiInput(){
  const ch=document.getElementById('addKChar').value.trim();
  const status=document.getElementById('addKAutoStatus');
  if(!ch){if(status)status.textContent='';return}
  if(autoFillTimer)clearTimeout(autoFillTimer);
  autoFillTimer=setTimeout(async()=>{
    const existing=kanjiDB.find(k=>k.char===ch);
    if(existing){
      document.getElementById('addKRead').value=existing.read;
      document.getElementById('addKNew').value=existing.newS;
      document.getElementById('addKOld').value=existing.oldS;
      document.getElementById('addKMeaning').value=existing.meaning;
      document.getElementById('addKSym').checked=!!existing.sym;
      document.getElementById('addKNg').checked=!!existing.ng;
      if(status)status.textContent=`✨「${ch}」は辞書に登録済みのため自動表示しました`;
      return;
    }
    if(SURNAME_DICT[ch]){
      document.getElementById('addKNew').value=SURNAME_DICT[ch][0];
      document.getElementById('addKOld').value=SURNAME_DICT[ch][1];
    }
    document.getElementById('addKSym').checked=SYMMETRIC_SET.has(ch);
    if(status)status.textContent=`🔍「${ch}」の読み・画数・意味を自動検索中...`;
    try{
      const res=await fetch(`https://kanjiapi.dev/v1/kanji/${encodeURIComponent(ch)}`);
      if(res.ok){
        const data=await res.json();
        const kuns=(data.kun_readings||[]).slice(0,3).map(r=>r.split('.')[0]);
        const names=(data.name_readings||[]).slice(0,3);
        const ons=(data.on_readings||[]).slice(0,2).map(r=>r.replace(/[ァ-ン]/g,s=>String.fromCharCode(s.charCodeAt(0)-0x60)));
        const reads=Array.from(new Set([...kuns,...names,...ons])).filter(Boolean).join('・');
        const newS=data.stroke_count||parseInt(document.getElementById('addKNew').value,10)||10;
        const oldS=getOldStrokeOf(ch,newS);
        const meaning=translateMeaningHints(data.meanings);
        if(reads)document.getElementById('addKRead').value=reads;
        document.getElementById('addKNew').value=newS;
        document.getElementById('addKOld').value=oldS;
        document.getElementById('addKMeaning').value=meaning;
        if(status)status.textContent=`✅「${ch}」の読み・画数（旧${oldS}画/新${newS}画）・意味を自動入力しました！`;
        return;
      }
    }catch(e){}
    if(status)status.textContent=`ℹ️「${ch}」の情報を入力して登録してください。`;
  },250);
}

/* ===== 五格・三才・スコア計算 ===== */
function getElement(n){
  const d=n%10;
  if(d===1||d===2)return'木';
  if(d===3||d===4)return'火';
  if(d===5||d===6)return'土';
  if(d===7||d===8)return'金';
  return'水';
}
function judgeSansai(ten,jin,chi){
  const e1=getElement(ten),e2=getElement(jin),e3=getElement(chi);
  const combo=`${e1}・${e2}・${e3}`;
  if(SANSAI_DAIKICHI.has(combo))return{combo,rank:'大吉',isGood:true};
  if(SANSAI_KICHI.has(combo))return{combo,rank:'吉',isGood:true};
  return{combo,rank:'凶',isGood:false};
}
function calcPriorityScore(item){
  let score=0;
  if(item.sansai.rank==='大吉')score+=45;
  else if(item.sansai.rank==='吉')score+=25;
  else score-=20;
  score+=(GOKAKU_SCORE_MAP[item.jinRank]||0);
  score+=(GOKAKU_SCORE_MAP[item.chiRank]||0);
  score+=(GOKAKU_SCORE_MAP[item.gaiRank]||0);
  score+=(GOKAKU_SCORE_MAP[item.souRank]||0);
  score+=(SHIGOTO_KATEI_SCORE_MAP[item.shigotoRank]||0);
  score+=(SHIGOTO_KATEI_SCORE_MAP[item.kateiRank]||0);
  return score;
}
function onSurnameCharInput(idx){
  const ch=document.getElementById(`sChar${idx}`).value.trim();
  if(ch&&SURNAME_DICT[ch]){
    document.getElementById(`sNew${idx}`).value=SURNAME_DICT[ch][0];
    document.getElementById(`sOld${idx}`).value=SURNAME_DICT[ch][1];
  }else if(!ch){
    document.getElementById(`sNew${idx}`).value=0;
    document.getElementById(`sOld${idx}`).value=0;
  }
  updateSurnameStatus();
}
function getSurnameData(){
  const chars=[],newArr=[],oldArr=[];
  for(let i=0;i<3;i++){
    const c=document.getElementById(`sChar${i}`).value.trim();
    const n=parseInt(document.getElementById(`sNew${i}`).value,10)||0;
    const o=parseInt(document.getElementById(`sOld${i}`).value,10)||0;
    if(n>0||o>0){
      chars.push(c||`(${i+1}字)`);
      newArr.push(n>0?n:o);
      oldArr.push(o>0?o:n);
    }
  }
  return{chars,newArr,oldArr};
}
function updateSurnameStatus(){
  const{chars,newArr,oldArr}=getSurnameData();
  const box=document.getElementById('surnameStatus');
  if(newArr.length===0){box.textContent='苗字の画数を1文字以上入力してください。';return}
  const sumNew=newArr.reduce((a,b)=>a+b,0);
  const sumOld=oldArr.reduce((a,b)=>a+b,0);
  const note=newArr.length===1?'1文字苗字のため霊数(+1)を天格・外格に自動適用':`${newArr.length}文字苗字・霊数なし`;
  box.textContent=`苗字「${chars.join('')}」：新字体合計 ${sumNew}画 / 旧字体合計 ${sumOld}画（${note}）`;
}
function isGoodStroke(num,sites,gender){
  if(num<1||num>81)return false;
  if(gender==='girl'&&GIRL_AVOID.has(num))return false;
  const e=luckTable[num];
  if(!e)return false;
  if(sites.tora&&!e.tora)return false;
  if(sites.biz&&!e.biz)return false;
  if(sites.shiawase&&!e.shiawase)return false;
  return true;
}
function getAvailableKanjiForStroke(stroke,mode,filterNg,filterSym){
  return kanjiDB.filter(k=>{
    if(filterNg&&k.ng)return false;
    if(filterSym&&!k.sym)return false;
    if(mode==='strict')return k.newS===stroke&&k.oldS===stroke;
    if(mode==='old')return k.oldS===stroke;
    return k.newS===stroke;
  });
}
function calculatePatterns(){
  updateSurnameStatus();
  ensureNetKanjiIndex();
  const{newArr,oldArr}=getSurnameData();
  if(newArr.length===0){alert('苗字の画数を入力してください。');return}
  const useLen2=document.getElementById('len2').checked;
  const useLen3=document.getElementById('len3').checked;
  if(!useLen2&&!useLen3){alert('「2文字名」または「3文字名」にチェックを入れてください。');return}
  const minS=Math.max(1,parseInt(document.getElementById('minStroke').value,10)||1);
  const maxS=Math.min(35,parseInt(document.getElementById('maxStroke').value,10)||30);
  const mode=document.querySelector('input[name="countMode"]:checked').value;
  const sites={
    tora:document.getElementById('siteTora').checked,
    biz:document.getElementById('siteBiz').checked,
    shiawase:document.getElementById('siteShiawase').checked
  };
  if(!sites.tora&&!sites.biz&&!sites.shiawase){alert('判定サイトを1つ以上選択してください。');return}
  const filterSansai=document.getElementById('filterSansai').checked;
  const filterNg=document.getElementById('filterNg').checked;
  const filterSym=document.getElementById('filterSym').checked;
  const filterSK=!!(document.getElementById('filterShigotoKatei')&&document.getElementById('filterShigotoKatei').checked);
  const gender=document.getElementById('genderSelect').value;
  const sArr=(mode==='new')?newArr:oldArr;
  const isOne=(sArr.length===1);
  const surnameSum=sArr.reduce((a,b)=>a+b,0);
  const lastS=sArr[sArr.length-1];
  const tenkaku=isOne?surnameSum+1:surnameSum;
  const tenkakuGood=isGoodStroke(tenkaku,sites,'none');
  const validS=[];
  for(let s=minS;s<=maxS;s++){
    const cnt=getAvailableKanjiForStroke(s,mode,filterNg,filterSym).length;
    if(filterSym&&cnt===0)continue;
    validS.push(s);
  }
  const results=[];
  const evalAndPush=(strokes,jinkaku,chikaku,gaikaku,soukaku,shigoto,katei)=>{
    if(!isGoodStroke(jinkaku,sites,gender)||!isGoodStroke(chikaku,sites,gender)||!isGoodStroke(soukaku,sites,gender))return;
    const gaikakuGood=isGoodStroke(gaikaku,sites,gender);
    const gaiRank=getEffectiveRank(gaikaku,sites,gender);
    const gaikakuIsKake=!gaikakuGood&&tenkakuGood&&gaiRank==='凶';
    if(!gaikakuGood&&!gaikakuIsKake)return;
    const shigotoGood=isGoodStroke(shigoto,sites,gender);
    const kateiGood=isGoodStroke(katei,sites,gender);
    if(filterSK&&(!shigotoGood||!kateiGood))return;
    const sansai=judgeSansai(tenkaku,jinkaku,chikaku);
    if(filterSansai&&!sansai.isGood)return;
    const jinRank=getEffectiveRank(jinkaku,sites,gender);
    const chiRank=getEffectiveRank(chikaku,sites,gender);
    const souRank=getEffectiveRank(soukaku,sites,gender);
    const shigotoRank=getEffectiveRank(shigoto,sites,gender);
    const kateiRank=getEffectiveRank(katei,sites,gender);
    const item={
      len:strokes.length,strokes,tenkaku,tenkakuGood,jinkaku,chikaku,gaikaku,soukaku,
      shigoto,katei,gaikakuGood,gaikakuIsKake,shigotoGood,kateiGood,
      jinRank,chiRank,gaiRank,souRank,shigotoRank,kateiRank,
      sansai,gender
    };
    item.score=calcPriorityScore(item);
    results.push(item);
  };
  if(useLen2){
    for(const n1 of validS){
      for(const n2 of validS){
        const jinkaku=lastS+n1,chikaku=n1+n2,soukaku=surnameSum+n1+n2;
        const gaikaku=isOne?(soukaku+1)-jinkaku:soukaku-jinkaku;
        const shigoto=surnameSum+n1;
        const katei=chikaku+lastS;
        evalAndPush([n1,n2],jinkaku,chikaku,gaikaku,soukaku,shigoto,katei);
      }
    }
  }
  if(useLen3){
    for(const n1 of validS){
      for(const n2 of validS){
        for(const n3 of validS){
          const jinkaku=lastS+n1,chikaku=n1+n2+n3,soukaku=surnameSum+n1+n2+n3;
          const gaikaku=isOne?(soukaku+1)-jinkaku:soukaku-jinkaku;
          const shigoto=surnameSum+n1;
          const katei=chikaku+lastS;
          evalAndPush([n1,n2,n3],jinkaku,chikaku,gaikaku,soukaku,shigoto,katei);
        }
      }
    }
  }
  renderPatternTable(results,mode,filterNg,filterSym,tenkaku,tenkakuGood);
}
function renderPatternTable(results,mode,filterNg,filterSym,tenkaku,tenkakuGood){
  const tbody=document.getElementById('patternTableBody');
  const note=document.getElementById('calcRuleNote');
  ensurePatternCopyUI();
  ensurePatternLoadMoreUI();
  if(results.length===0){
    currentPatternResults=[];
    displayedPatternCount=0;
    updatePatternCopyUI();
    updatePatternLoadMoreUI();
    tbody.innerHTML='<tr><td colspan="7" style="padding:20px;color:var(--danger);">条件を満たす画数パターンが見つかりませんでした。</td></tr>';
    return;
  }
  results.sort((a,b)=>{
    if(b.score!==a.score)return b.score-a.score;
    if(a.strokes[0]!==b.strokes[0])return a.strokes[0]-b.strokes[0];
    if(a.strokes[1]!==b.strokes[1])return a.strokes[1]-b.strokes[1];
    return(a.strokes[2]||0)-(b.strokes[2]||0);
  });
  currentPatternResults=results;
  currentPatternFilterState={mode,filterNg,filterSym};
  displayedPatternCount=0;
  const tenInfo=getStrokeInfo(tenkaku,'none');
  const kakeNote=tenkakuGood
    ?`天格(${tenkaku}画・${tenInfo.rank})が吉以上のため、外格は欠け要素の「凶」まで減点付きで候補に含めています（大凶・最大凶は除外）。`
    :`天格(${tenkaku}画・${tenInfo.rank})が凶以下のため、外格も含め五格すべて吉以上のみを抽出しています。`;
  note.textContent=`純粋な運勢スコアが高い順に表示しています（同点は1文字目の画数が少ない順）。${kakeNote}`;
  tbody.innerHTML='';
  updatePatternCopyUI();
  appendPatternRows(PATTERN_PAGE_STEP,true);
}

/* ===== 漢字選定・プレビュー・レポート ===== */
function createKanjiChip(k,posIdx,colEl){
  const chip=document.createElement('div');
  chip.className='kanji-chip'+(isFavKanji(k.char)?' is-fav':'');
  chip.dataset.char=k.char;
  const symM=k.sym?'◈':'';
  const diffM=`旧${k.oldS}/新${k.newS}`;
  chip.innerHTML=`<span class="k-char">${k.char}</span><span class="k-meta">${symM}${diffM}</span>`;
  if(k.read)chip.title=`${k.char}（${k.read}｜旧${k.oldS}画/新${k.newS}画）：${k.meaning}`;
  chip.onclick=async()=>{
    if(favEditMode){
      toggleFavoriteKanji(k.char);
      return;
    }
    colEl.querySelectorAll('.kanji-chip').forEach(c=>c.classList.remove('picked'));
    chip.classList.add('picked');
    if(k.isNet&&!k.read){
      pickedKanji[posIdx]=k;
      updatePreviewBox('（読み・意味を取得中...）');
      await fetchNetKanjiDetail(k);
      chip.title=`${k.char}（${k.read}｜旧${k.oldS}画/新${k.newS}画）：${k.meaning}`;
    }
    pickedKanji[posIdx]=k;
    updatePreviewBox();
  };
  return chip;
}
function selectPatternForKanji(pattern,mode,filterNg,filterSym){
  currentSelectedPattern=pattern;
  currentKanjiFilterState={mode,filterNg,filterSym};
  pickedKanji=new Array(pattern.len).fill(null);
  ensureFavUI();
  ensureNetKanjiIndex();
  const sInfo=getStrokeInfo(pattern.soukaku,pattern.gender||'none');
  document.getElementById('selectedPatternLabel').textContent=`選択中：${pattern.strokes.join('画＋')}画（総格 ${pattern.soukaku}画・${sInfo.name}｜${pattern.score}点）`;
  const container=document.getElementById('kanjiColumns');
  container.innerHTML='';
  pattern.strokes.forEach((stroke,posIdx)=>{
    const cands=sortWithFavFirst(getAvailableKanjiForStroke(stroke,mode,filterNg,filterSym));
    const col=document.createElement('div');
    col.className='kanji-col';
    col.dataset.stroke=stroke;
    col.dataset.posIdx=posIdx;
    col.innerHTML=`<div class="kanji-col-header"><span>${posIdx+1}文字目（${stroke}画）</span><span class="col-count" style="font-size:.74rem;color:var(--muted);">厳選${cands.length}字</span></div><div style="font-size:.7rem;color:var(--primary);font-weight:700;margin-bottom:4px;">★ 厳選おすすめ</div><div class="kanji-list" id="klist-${posIdx}"></div><div style="font-size:.7rem;color:var(--muted);font-weight:700;margin:8px 0 4px 0;border-top:1px dashed var(--border);padding-top:6px;">🌐 常用・人名用（旧字体画数ベース）</div><div class="kanji-list" id="netlist-${posIdx}"></div>`;
    container.appendChild(col);
    const listEl=col.querySelector(`#klist-${posIdx}`);
    if(cands.length===0){
      listEl.innerHTML='<div style="font-size:.73rem;color:var(--muted);padding:4px;">厳選辞書なし（下の自動抽出から選べます）</div>';
    }else{
      cands.forEach(k=>listEl.appendChild(createKanjiChip(k,posIdx,col)));
    }
  });
  updateNetBlocks();
  updatePreviewBox();
}
function updateNetBlocks(){
  const cols=document.querySelectorAll('#kanjiColumns .kanji-col');
  if(!cols.length)return;
  const{mode,filterNg,filterSym}=currentKanjiFilterState;
  cols.forEach(col=>{
    const stroke=parseInt(col.dataset.stroke,10);
    const posIdx=parseInt(col.dataset.posIdx,10);
    const netEl=col.querySelector(`#netlist-${posIdx}`);
    const countEl=col.querySelector('.col-count');
    const baseCnt=getAvailableKanjiForStroke(stroke,mode,filterNg,filterSym).length;
    if(!netStrokeMap){
      netEl.innerHTML=`<div style="font-size:.72rem;color:var(--muted);padding:4px;">${netLoadingProgress||'読み込み準備中...'}</div>`;
      return;
    }
    const netCands=sortWithFavFirst(getNetKanjiForStroke(stroke,mode,filterNg,filterSym));
    if(countEl)countEl.textContent=`厳選${baseCnt}字 ＋ 他${netCands.length}字`;
    netEl.innerHTML='';
    if(netCands.length===0){
      netEl.innerHTML=`<div style="font-size:.72rem;color:var(--muted);padding:4px;">${netLoadingProgress||'該当する追加漢字はありません'}</div>`;
    }else{
      netCands.forEach(k=>netEl.appendChild(createKanjiChip(k,posIdx,col)));
      if(netLoadingProgress){
        const pDiv=document.createElement('div');
        pDiv.style.cssText='width:100%;font-size:.68rem;color:var(--primary);margin-top:4px;';
        pDiv.textContent=netLoadingProgress;
        netEl.appendChild(pDiv);
      }
    }
  });
}
function updatePreviewBox(extraNote){
  const box=document.getElementById('previewBox');
  if(!currentSelectedPattern){box.style.display='none';return}
  box.style.display='flex';
  const{chars}=getSurnameData(),surnameStr=chars.join('');
  const givenStr=pickedKanji.map((k,idx)=>k?k.char:`(${currentSelectedPattern.strokes[idx]}画)`).join('');
  document.getElementById('previewNameText').textContent=`${surnameStr} ${givenStr}`;
  const p=currentSelectedPattern;
  const g=p.gender||'none';
  const detailEl=document.getElementById('previewDetailText');
  detailEl.style.whiteSpace='pre-line';
  const gaiTag=p.gaikakuIsKake?'欠け要素':'';
  const line1=`天格:${formatStrokeLabel(p.tenkaku,'none')} / 人格:${formatStrokeLabel(p.jinkaku,g)} / 地格:${formatStrokeLabel(p.chikaku,g)}`;
  const line2=`外格:${formatStrokeLabel(p.gaikaku,g,gaiTag)} / 総格:${formatStrokeLabel(p.soukaku,g)}`;
  const line3=`仕事運:${formatStrokeLabel(p.shigoto,g)} / 家庭運:${formatStrokeLabel(p.katei,g)} ｜ 三才:${p.sansai.combo}(${p.sansai.rank}) ｜ 運勢スコア:${p.score}点`;
  const readSummary=pickedKanji.filter(Boolean).map(k=>`${k.char}[${k.read||'取得中'}・旧${k.oldS}/新${k.newS}]`).join(' / ');
  const lines=[line1,line2,line3];
  if(readSummary)lines.push(`選択漢字：${readSummary}`);
  if(extraNote)lines.push(extraNote);
  detailEl.textContent=lines.join('\n');
}
function saveCurrentCandidate(){
  if(!currentSelectedPattern)return;
  const{chars}=getSurnameData(),surnameStr=chars.join('');
  const givenStr=pickedKanji.map((k,idx)=>k?k.char:`〇(${currentSelectedPattern.strokes[idx]}画)`).join('');
  const readings=pickedKanji.filter(Boolean).map(k=>`${k.char}（旧${k.oldS}画/新${k.newS}画）：${k.read||'人名用漢字'}（${k.meaning||'良い意味'}）`);
  savedCandidates.push({fullName:`${surnameStr} ${givenStr}`,pattern:currentSelectedPattern,readings});
  localStorage.setItem('naming_saved_list_v1',JSON.stringify(savedCandidates));
  refreshSavedReport();
  updateBackupStatus();
  alert(`「${surnameStr} ${givenStr}」を提案リストに追加しました！`);
}
function refreshSavedReport(){
  document.getElementById('savedCount').textContent=savedCandidates.length;
  const out=document.getElementById('reportOutput');
  if(savedCandidates.length===0){out.value='';return}
  const hasKake=savedCandidates.some(item=>item.pattern&&item.pattern.gaikakuIsKake);
  const intro=hasKake
    ?'選択いただいた条件・流派基準にて、運勢バランスに優れたお名前候補を厳選いたしました。（※天格が吉以上のため外格に欠け要素を含む候補があります）'
    :'選択いただいた条件・流派基準にて、五格（人格・地格・外格・総格）すべてが吉数となるお名前候補を厳選いたしました。';
  const lines=[
    '【お名前候補 鑑定レポート】',
    intro,
    '----------------------------------------'
  ];
  savedCandidates.forEach((item,idx)=>{
    const p=item.pattern;
    const g=p.gender||'none';
    const shigoto=(p.shigoto!==undefined)?p.shigoto:((p.soukaku-p.chikaku)+p.strokes[0]);
    const katei=(p.katei!==undefined)?p.katei:(p.chikaku+(p.jinkaku-p.strokes[0]));
    const gaiTag=p.gaikakuIsKake?'欠け要素':'';
    lines.push(`\n■ 候補${idx+1}：${item.fullName}`);
    lines.push(`・画数構成：${p.strokes.join('画 ＋ ')}画`);
    lines.push('・五格判定：');
    lines.push(`  - 天格：${formatStrokeLabel(p.tenkaku,'none')}`);
    lines.push(`  - 人格：${formatStrokeLabel(p.jinkaku,g)}`);
    lines.push(`  - 地格：${formatStrokeLabel(p.chikaku,g)}`);
    lines.push(`  - 外格：${formatStrokeLabel(p.gaikaku,g,gaiTag)}`);
    lines.push(`  - 総格：${formatStrokeLabel(p.soukaku,g)}`);
    lines.push('・四運判定：');
    lines.push(`  - 仕事運（社会運）：${formatStrokeLabel(shigoto,g)}`);
    lines.push(`  - 家庭運：${formatStrokeLabel(katei,g)}`);
    lines.push(`・三才配置（五行）：${p.sansai.combo}（${p.sansai.rank}）`);
    if(item.readings.length>0){
      lines.push('・漢字の読みと意味：');
      item.readings.forEach(r=>lines.push(`  - ${r}`));
    }
  });
  lines.push('\n----------------------------------------');
  out.value=lines.join('\n');
}
function clearSavedList(){
  if(!confirm('提案リストをすべて消去しますか？'))return;
  savedCandidates=[];
  localStorage.removeItem('naming_saved_list_v1');
  refreshSavedReport();
  updateBackupStatus();
}
function copyReportText(){
  const out=document.getElementById('reportOutput');
  if(!out.value)return;
  copyTextToClipboard(out.value,()=>alert('提案テキストをコピーしました！'));
}
function addCustomKanji(){
  const char=document.getElementById('addKChar').value.trim();
  const read=document.getElementById('addKRead').value.trim()||'未設定';
  const newS=parseInt(document.getElementById('addKNew').value,10);
  const oldS=parseInt(document.getElementById('addKOld').value,10);
  const meaning=document.getElementById('addKMeaning').value.trim()||'良い意味';
  const sym=document.getElementById('addKSym').checked;
  const ng=document.getElementById('addKNg').checked;
  if(!char||!newS||!oldS){alert('漢字・新字体画数・旧字体画数を入力してください。');return}
  const idx=kanjiDB.findIndex(k=>k.char===char);
  const entry={char,newS,oldS,sym,ng,read,meaning};
  if(idx>=0)kanjiDB[idx]=entry;
  else kanjiDB.unshift(entry);
  localStorage.setItem('naming_kanji_db_v2',JSON.stringify(kanjiDB));
  document.getElementById('addKChar').value='';
  document.getElementById('addKRead').value='';
  document.getElementById('addKMeaning').value='';
  const status=document.getElementById('addKAutoStatus');
  if(status)status.textContent='';
  updateBackupStatus();
  alert(`「${char}（旧${oldS}画 / 新${newS}画）」を辞書に登録しました！（現在 ${kanjiDB.length}字登録済み）`);
}
function renderLuckGrid(){
  const grid=document.getElementById('luckGrid');
  grid.innerHTML='';
  for(let i=1;i<=81;i++){
    const st=luckTable[i];
    const info=getStrokeInfo(i,'none');
    const c=info.isSuper?'#b91c1c':(info.isGreat?'var(--primary)':'var(--muted)');
    const cell=document.createElement('div');
    cell.className='luck-cell';
    cell.innerHTML=`<strong>${i}画</strong><span style="display:block;font-size:.66rem;color:${c};">${info.name}・${info.rank}${info.note?`(${info.note})`:''}</span><div class="luck-toggles"><button class="luck-btn ${st.tora?'on':''}" onclick="toggleLuck(${i},'tora')">虎</button><button class="luck-btn ${st.biz?'on':''}" onclick="toggleLuck(${i},'biz')">biz</button><button class="luck-btn ${st.shiawase?'on':''}" onclick="toggleLuck(${i},'shiawase')">幸</button></div>`;
    grid.appendChild(cell);
  }
}
function toggleLuck(num,site){
  luckTable[num][site]=!luckTable[num][site];
  localStorage.setItem('naming_luck_table_v1',JSON.stringify(luckTable));
  renderLuckGrid();
}
function resetLuckData(){
  if(!confirm('吉数判定テーブルを初期状態に戻しますか？'))return;
  luckTable=createDefaultLuckTable();
  localStorage.setItem('naming_luck_table_v1',JSON.stringify(luckTable));
  renderLuckGrid();
}
function switchTab(tabName,btn){
  document.querySelectorAll('.tab-content').forEach(el=>el.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(el=>el.classList.remove('active'));
  document.getElementById(`tab-${tabName}`).classList.add('active');
  if(btn)btn.classList.add('active');
  if(tabName==='settings'){
    ensureAutoFillUI();
    ensureBackupUI();
  }
}

/* ===== 初期化 ===== */
ensureMaxStrokeDefault();
ensureSansaiDefault();
ensureExtraLuckUI();
ensureFavUI();
ensurePatternCopyUI();
ensurePatternLoadMoreUI();
updateSurnameStatus();
renderLuckGrid();
refreshSavedReport();
ensureAutoFillUI();
ensureBackupUI();
