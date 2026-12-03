const api=window.workbench,$=s=>document.querySelector(s);
// One consistent 24px grid, 1.7 stroke, round joins: simple silhouettes read far
// better at 18px than the previous mixed-weight drawings.
const iconPaths={
 video:'<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="m10 8 6 4-6 4z"/>',
 data:'<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 3.5v17M14.5 3.5v17"/>',
 capture:'<rect x="2.5" y="6" width="14" height="12" rx="2.5"/><circle cx="9.5" cy="12" r="3.2"/><path d="M16.5 9.5h5v8h-5z"/><path d="m16.5 9.5 2.5-2.5M19 6V4"/>',
 editor:'<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><rect x="8.5" y="8.5" width="7" height="7" rx="1.5"/><path d="M3.5 7V5.5A2 2 0 0 1 5.5 3.5H7M17 3.5h1.5a2 2 0 0 1 2 2V7M20.5 17v1.5a2 2 0 0 1-2 2H17M7 20.5H5.5a2 2 0 0 1-2-2V17"/>',
 models:'<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m12 8.2 1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z"/>',
 review:'<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m7 12.4 3.4 3.4L17 8.6"/>',
 train:'<path d="M3.5 19.5h17"/><path d="M6.5 16.5v-4M11 16.5v-8M15.5 16.5v-5.5M20 16.5V6"/>',
 export:'<path d="M4 7h15l-3-3M20 17H5l3 3M20 7v4M4 17v-4"/>',
 validate:'<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M7.5 14.5l3-3.5 2.5 2.5 3.5-4.5"/>',
 advanced:'<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M9.5 3.5v17M9.5 10h11M9.5 15h11"/>',
 plus:'<path d="M12 4.5v15M4.5 12h15"/>',
 select:'<path d="M5 3.5 6.6 12l2-2.6 3.4.9z"/><path d="m11.5 12 6.5 6.5"/>',
 detect:'<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><rect x="7.5" y="9" width="9" height="6" rx="1"/>',
 segment:'<path d="M8.4 3.4 20.6 6.2 17.6 19.4 5.4 16.6z"/><circle cx="8.4" cy="3.4" r="1.7"/><circle cx="20.6" cy="6.2" r="1.7"/><circle cx="5.4" cy="16.6" r="1.7"/><circle cx="17.6" cy="19.4" r="1.7"/>',
 pose:'<circle cx="12" cy="4.4" r="2.4"/><path d="M12 6.9v5.4M6.4 9.4 12 11.4l5.6-2M12 12.3 7.3 19.6M12 12.3l4.7 7.3"/>',
 obb:'<path d="m8.2 5.6 12.2 3.2-3 11.6L5.2 17.2z"/><path d="M15.6 2.6h5.8v5.8"/>',
 classify:'<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M7.5 9h9M7.5 12.6h9M7.5 16.2h5.5"/>'
};
window.workflowIcon=name=>'<svg class="workflow-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(iconPaths[name]||iconPaths.detect)+'</svg>';
for(const button of document.querySelectorAll('.nav-item[data-page]'))button.querySelector('span').innerHTML=workflowIcon(button.dataset.page);
$('#new-project>span').innerHTML=workflowIcon('plus');
for(const button of document.querySelectorAll('[data-task]')){button.firstChild.textContent='';button.insertAdjacentHTML('afterbegin',workflowIcon(button.dataset.task));}
$('#tool-select').innerHTML=workflowIcon('select')+'选择';
const taskNames={detect:'目标检测',segment:'实例分割',pose:'姿态检测',obb:'旋转框检测',classify:'图片分类'};
const taskHints={detect:'拖动画矩形框，标出每个目标的位置。',segment:'逐点勾画实例轮廓，双击或 Enter 完成多边形。',pose:'先框对象，再放置或顺序点选关键点；支持人、狗与自定义模板。',obb:'先画框，再通过旋转手柄调整方向。',classify:'为整张图片选择一个类别，不需要画框。'};
// Which shapes each task can actually train on. The picker only offers these,
// so a project can never hold a shape its task cannot learn.
const taskShapes={
 detect:[{id:'rectangle',icon:'detect',name:'矩形框',hint:'最常用的目标定位方式，适合人、车、动物等。'},
         {id:'polygon',icon:'segment',name:'多边形',hint:'沿物体边缘逐点勾画；训练时按外接矩形使用，原始轮廓会保留。'},
         {id:'rotation',icon:'obb',name:'旋转矩形框',hint:'带方向的框，适合斜放物体或航拍；选择后项目会按旋转框任务训练。'},
         {id:'circle',icon:'detect',name:'圆形',hint:'拖动画圆，适合圆形目标；训练时按外接矩形使用，原始圆形会保留。'}],
 segment:[{id:'polygon',icon:'segment',name:'多边形',hint:'沿物体边缘逐点勾画，适合不规则轮廓。'},
          {id:'brush',icon:'segment',name:'画笔',hint:'按住鼠标左键涂画轮廓，适合快速圈出不规则目标。'},
          {id:'circle',icon:'detect',name:'圆形',hint:'拖动画圆；训练时按外接矩形使用，原始圆形会保留。'}],
 pose:[{id:'rectangle',icon:'pose',name:'矩形框 + 关键点',hint:'先框出对象，再放置或点选骨点。'}],
 obb:[{id:'rotation',icon:'obb',name:'旋转矩形框',hint:'带方向的框，适合航拍、文字、斜放物体。'}],
 classify:[{id:'image',icon:'classify',name:'整图类别',hint:'每张图片只选一个类别，不需要画框。'}]
};
let newShape='rectangle';
let state={ready:false,project:null},page='data',items=[],paging={page:0,pages:1},galleryKey='',projectKey='',modelKey='',modelsContext='',modelGeneration=0,newTask='detect',projectsHome='',newRootEdited=false,toastTimer,searchTimer,loadSequence=0,refreshPending=null,trainingPending=false;
// Explicit Save confirms review; internal navigation saves remain drafts.
function toast(message){$('#toast').textContent=message;$('#toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').hidden=true,6000);}
async function rpc(method,args={}){
 const result=await api.rpc(method,args);if(!result.ok)throw new Error(result.error);
 // These writes can change membership or provenance without changing counts.
 if(['create_project','open_project','import_project','save_annotation','import_images','remove_image','remove_images','restore_recycle','accept_tracking_frame','start_training'].includes(method))invalidateSplitPreview();
 return result.result;
}
window.editor=new AnnotationEditor({rpc,toast,isEditor:()=>page==='editor'||(page==='video'&&!$('#tracking-editor-host').hidden),navigate:step=>navigate(step),prepareNext:()=>window.canvasNavigation?.prepareNext()??window.videoTracking?.prepareSaveNext?.()??prepareDatasetNext(),onSave:()=>{galleryKey='';if(window.videoTracking?.ownsTimeline())return;clearTimeout(saveRefreshTimer);saveRefreshTimer=setTimeout(()=>loadImages().catch(e=>toast(e.message)),160);}});
const editor=window.editor;
let saveRefreshTimer;

let pageRequest=null,pageTask=null;
function go(next,{openDefault=true}={}){
 pageRequest={next,openDefault};if(pageTask)return pageTask;
 let operation;
 operation=Promise.resolve().then(async()=>{while(pageRequest){const target=pageRequest;pageRequest=null;await showPage(target.next,target.openDefault);}}).finally(()=>{if(pageTask===operation)pageTask=null;});
 pageTask=operation;return operation;
}
async function showPage(next,openDefault){
 if(page==='validate'&&next!==page)$('#validation-video').pause();
 if(next===page){if(next==='models'||next==='train')await window.artifactManager?.refreshModels();if(next==='video'||next==='video-review')await window.videoTracking?.refresh();return;}

 const review=next==='review';
 try{
  if(next!==page){if(editor.confirming)await editor.confirming;await window.videoTracking?.beforeNavigate(next);await editor.settleEdits();}
  if(next==='review'){$('#image-filter').value='pending';paging.page=0;next='data';await loadImages();}
  if(next==='editor'&&!state.project){showNew();return;}
  page=next;
  document.querySelectorAll('main>section').forEach(section=>section.hidden=section.id!=='page-'+page);
  await window.videoTracking?.mount(next,openDefault);
  document.querySelectorAll('.nav-item[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===(review?'review':page)));
  $('#crumb-page').textContent=review?'人工审查 · 待确认图片':{design:'模型结构设计',data:'数据与标注',capture:'WiFi 摄像头采集',video:'视频追踪标注','video-review':'视频待微调',editor:'标注画布',models:'模型预标注',train:'模型训练',validate:'模型验证',export:'模型转换与量化'}[page];
  if(page==='capture')void window.maixcam?.refresh();
  if(page==='video'||page==='video-review')await window.videoTracking?.refresh();
  // The image list drives the canvas. On a fresh start it is still empty, so an
  // entry into the canvas used to leave a blank picture with an empty label list.
  if(page==='editor'&&openDefault){
   if(!items.length&&state.project)await loadImages();
   if(!editor.name&&items[0])await openImage(items[0].name);
   else editor.fit();
  }
  if(page==='train'||page==='models'||page==='export')await refreshModels();
 if(page==='models'||page==='train')await window.artifactManager?.refreshModels();
  if(page==='export'){refreshExportSource();renderExport(state);}
  if(page==='train')refreshTrainingResults();
  if(page==='data')await loadImages();
  if(page==='data'||page==='train')refreshSplitPreview(true);
  if(page==='validate'){await refreshModels();await refreshValidationPlots();}
 }catch(e){toast(e.message);}
}
// A photo that should not be in the dataset (blurred, duplicated, wrong class)
// leaves the project here instead of sitting in the queue forever. Unsaved edits
// are written first so they move to removed/ together with the picture, and the
// next picture opens automatically so reviewing can continue.
const removalKey=root=>'annotation-workbench:skip-remove-confirm:'+root;
function skipsRemoval(root=state.project?.root){try{return !!root&&localStorage.getItem(removalKey(root))==='1';}catch{return false;}}
function syncRemovalPreference(){$('#reset-remove-confirm').hidden=!skipsRemoval();}
async function confirmRemoval(name,video=false){
 const root=state.project?.root;
 if(skipsRemoval(root))return true;
 const dialog=$('#remove-image-dialog');
 if(dialog.open)return false;
 $('#remove-image-question').textContent=video?`移除「${name}」的视频微调草稿？`:`把「${name}」移出这个数据集？`;
 $('#remove-image-detail').textContent=video?'草稿移入项目回收站，可恢复；数据集中已审核的副本保留。':'图片、标注和训练/验证划分将移入项目回收站，可单项或批量恢复。';
 $('#remove-image-remember').checked=false;dialog.returnValue='';
 return new Promise(resolve=>{
  dialog.addEventListener('close',()=>{
   const accepted=dialog.returnValue==='remove';
   if(accepted&&$('#remove-image-remember').checked){try{localStorage.setItem(removalKey(root),'1');}catch{}}
   syncRemovalPreference();resolve(accepted&&state.project?.root===root);
  },{once:true});
  dialog.showModal();
 });
}
$('#remove-image-confirm').onclick=()=>$('#remove-image-dialog').close('remove');
for(const id of ['#remove-image-cancel','#remove-image-close'])$(id).onclick=()=>$('#remove-image-dialog').close('cancel');
$('#reset-remove-confirm').onclick=()=>{try{localStorage.removeItem(removalKey(state.project?.root));}catch{}syncRemovalPreference();toast('已恢复当前项目的移除确认。');};
async function removeImage(name,quiet=false){
 const target=name||editor.name,projectRoot=state.project?.root;
 if(!target)return;
 if(!quiet&&!await confirmRemoval(target))return;
 const index=items.findIndex(item=>item.name===target);
 const origin=page,removedCurrent=editor.name===target;
 try{
  // Write pending edits first so they travel into removed/ with the picture.
  if(editor.name===target)await editor.settleEdits();
  if(state.project?.root!==projectRoot)return;
  const result=await rpc('remove_image',{name:target,purge:false,project_root:projectRoot});
  if(state.project?.root!==projectRoot)return;
  window.canvasNavigation?.forget(target);window.datasetTools?.forget(target);
  // Let go of the picture before refreshing, otherwise the filmstrip or the
  // canvas asks for a thumbnail of a file that is already gone.
  if(editor.name===target)editor.forget();
  const refreshed=await loadImages();
  // Prefer the refreshed list; fall back to the live one if a concurrent refresh
  // won the token race and returned early.
  const list=Array.isArray(refreshed)?refreshed:items;
  const next=list[Math.min(index,list.length-1)]||list[0];
  const continueCanvas=origin==='editor'&&page===origin&&removedCurrent&&!!next;
  if(continueCanvas)await openImage(next.name);
  toast(`已移除「${target}」（含 ${result.removed.length} 个文件）${continueCanvas?'，已切到下一张。':'。'}`);
 }catch(error){toast(error.message);}
}
$('#remove-image').onclick=()=>removeImage();
async function openImage(name){
 try{
  if(page!=='editor')await go('editor',{openDefault:false});
  if(page!=='editor')return;
  const opened=await editor.open(name);
  if(opened&&editor.name===name){
   window.videoTracking?.imageOpened(name);
   renderFilmstrip();
   const index=items.findIndex(item=>item.name===name);
   if(index>=0)editor.warmImage(items[index+1]?.name);
  }
  return opened&&editor.name===name;
 }
 catch(e){toast(e.message);return false;}
}
// Navigation follows the whole filtered list, not just the loaded page: stepping
// past the end pulls the next page in and opens its first image, so a long
// dataset can be worked through without going back to the grid.
function prepareDatasetNext(){
 const origin=page,root=state.project?.root,name=editor.name,filter=$('#image-filter').value,search=$('#image-search').value;
 const size=Number($('#page-size').value)||24;
 const index=items.findIndex(item=>item.name===name);
 const savedItem=items[index],position=paging.page*size+index;
 const removedFromFilter=filter==='pending'||filter==='unlabeled'||filter==='draft';
 const cachedNext=!removedFromFilter&&savedItem?items[index+1]:null;
 if(items[index+1])editor.prefetchImage(items[index+1].name).catch(()=>{});
 const current=()=>page===origin&&state.project?.root===root&&editor.name===name&&!editor.requestedName&&$('#image-filter').value===filter&&$('#image-search').value===search;
 return async()=>{
  if(!current())return;
  window.canvasNavigation?.save(name,'dataset',savedItem);
  if(cachedNext){
   await openImage(cachedNext.name);
   if(editor.name===cachedNext.name){window.canvasNavigation?.arrive(cachedNext.name,'dataset',cachedNext);renderFilmstrip();}
   return;
  }
  if(index<0)return;
  await loadImages();if(!current())return;
  // Saved images disappear from pending/draft filters. Use the pre-save position,
  // rather than finding the vanished image and accidentally restarting the list.
  let target=position+(removedFromFilter?0:1);
  const total=paging.total;
  if(!total){toast('当前筛选下的图片已全部审核完成。');return;}
  if(target>=total){
   if(!removedFromFilter){toast('已保存并审核，已经是最后一张。');return;}
   target=0;
  }
  const targetPage=Math.floor(target/size);
  if(paging.page!==targetPage){paging.page=targetPage;await loadImages();}
  if(!current()||paging.page!==targetPage)return;
  const next=items[target%size];
  if(next&&next.name!==name){await openImage(next.name);if(editor.name===next.name){window.canvasNavigation?.arrive(next.name,'dataset',next);renderFilmstrip();}}
 };
}
async function navigate(step){
 const historical=window.canvasNavigation?.navigate(step,'dataset');if(historical)return historical;
 if(!items.length)return;
 const size=Number($('#page-size').value)||24;
 let index=items.findIndex(item=>item.name===(editor.requestedName||editor.name));
 if(index<0)index=step>0?-1:items.length;
 const absolute=Math.max(0,Math.min(paging.total-1,paging.page*size+index+step));
 const targetPage=Math.floor(absolute/size),targetIndex=absolute%size;
 if(targetPage!==paging.page){paging.page=targetPage;await loadImages();}
 if(items[targetIndex])await openImage(items[targetIndex].name);
}
async function jumpTo(edge){
 if(!items.length)return;
 if(edge==='first'){paging.page=0;await loadImages();if(items.length)await openImage(items[0].name);}
 else{paging.page=Math.max(0,paging.pages-1);await loadImages();if(items.length)await openImage(items[items.length-1].name);}
}
async function loadImages(){
 if(page==='video'||page==='editor'&&window.videoTracking?.ownsTimeline())return items;
 const token=++loadSequence,projectRoot=state.project?.root;
 // Tracked so a refresh that loses the race can wait for the winner instead of
 // reporting names from before the change (see below).
 const run=(async()=>{
  const result=await api.images({projectRoot,page:paging.page,filter:$('#image-filter').value,search:$('#image-search').value.trim(),dpr:window.devicePixelRatio||1,size:Number($('#page-size').value)||24,thumbnails:page==='data'});
  if(token!==loadSequence||projectRoot!==state.project?.root)return null;
  items=result.items;paging=result;$('#image-total').textContent=result.total+' 张图片';$('#page-number').textContent=(result.page+1)+' / '+result.pages;$('#prev-page').disabled=!result.page;$('#next-page').disabled=result.page>=result.pages-1;
  if(page==='data'){
  const gallery=$('#gallery');gallery.replaceChildren();
  if(!items.length){const box=document.createElement('div');box.className='empty-gallery';const title=document.createElement('strong'),description=document.createElement('p');const emptyProject=state.project&&state.project.counts.total===0;title.textContent=emptyProject?'项目已创建，尚未导入数据':state.project?'没有符合筛选条件的图片':'还没有项目';description.textContent=emptyProject?'点击“导入数据”添加图片或视频，之后开始标注。':state.project?'调整筛选条件或清除搜索词。':'先新建项目，再导入图片或视频。';box.append(title,description);if(emptyProject){const action=document.createElement('button');action.className='primary';action.textContent='导入数据';action.onclick=()=>$('#import-data').click();box.append(action);}if(!state.project){const action=document.createElement('button');action.className='primary';action.textContent='新建项目';action.onclick=()=>showNew();box.append(action);}gallery.append(box);}
  for(const item of items){
   const tile=document.createElement('article');tile.className='image-tile';tile.dataset.name=item.name;
   const button=document.createElement('button');button.type='button';button.className='tile-open';button.setAttribute('aria-label','标注 '+item.name);
   const img=document.createElement('img');img.src=item.thumbnail;img.alt=item.name;
   const detail=document.createElement('div'),name=document.createElement('strong'),status=document.createElement('small');detail.className='tile-info';name.textContent=item.name;status.textContent={checked:'✓ 已审核',draft:item.annotated?'● 已标注':'已保存，未标注',unlabeled:'未标注'}[item.status];status.className=item.status;detail.append(name,status);button.append(img,detail);button.onclick=()=>openImage(item.name);
   const select=document.createElement('input');select.type='checkbox';select.className='tile-select';select.setAttribute('aria-label','选择 '+item.name);select.onchange=()=>window.datasetTools?.select(item.name,select.checked);
   const drop=document.createElement('button');drop.className='tile-remove';drop.type='button';drop.textContent='移除';drop.title='把这张图片移出数据集';drop.onclick=()=>removeImage(item.name);
   tile.append(button,select,drop);
   if(item.aiCount!==null&&item.aiCount!==undefined){const preview=document.createElement('button');preview.type='button';preview.className='tile-ai-preview';preview.textContent=`AI 预览 · ${item.aiCount}`;preview.onclick=()=>window.aiPreview?.open(item.name);tile.append(preview);}
   gallery.append(tile);
  }
  window.aiPreview?.renderTiles();
  }
  window.datasetTools?.sync();
  renderFilmstrip();
  return items;
 })();
 refreshPending=run;
 try{
  // More than one background refresh can supersede this page request.
  let pending=run;
  while(await pending===null&&refreshPending&&refreshPending!==pending)pending=refreshPending;
  return items;
 }finally{if(refreshPending===run)refreshPending=null;}
}
function setFilmMarker(button,status,annotated){
 let badge=button.querySelector('.film-status');if(!badge){badge=document.createElement('span');badge.className='film-status';button.append(badge);}
 badge.dataset.status=status==='checked'?'checked':annotated?'annotated':'unlabeled';
 badge.textContent=status==='checked'?'✓ 已审核':annotated?'● 已标注':'○ 未标注';
 button.title=button.dataset.name+' · '+badge.textContent;
}
function renderFilmstrip(){
 const strip=$('#filmstrip'),old=new Map([...strip.children].map(node=>[node.dataset.name,node])),keep=new Set();
 const visible=new Set(items.map(item=>item.name)),retained=(window.canvasNavigation?.retained('dataset')||[]).filter(item=>!visible.has(item.name));
 for(const [index,item] of [...retained,...items].entries()){
  let button=old.get(item.name);
  if(!button){
   button=document.createElement('button');button.dataset.name=item.name;
   const image=document.createElement('img'),name=document.createElement('small');image.alt=item.name;name.textContent=item.name;
   button.append(image,name);button.onclick=()=>openImage(item.name);
  }
  const image=button.querySelector('img');
  if(item.thumbnail&&image.getAttribute('src')!==item.thumbnail)image.src=item.thumbnail;
  button.className='film-item'+(item.name===editor.name?' selected':'');setFilmMarker(button,item.status,item.annotated);keep.add(button);
  if(strip.children[index]!==button)strip.insertBefore(button,strip.children[index]||null);
 }
 for(const button of [...strip.children])if(!keep.has(button))button.remove();
 window.datasetTools?.markCurrent();
 queueFilmThumbnail();
}
let filmThumbnailTimer,filmThumbnailBusy=false;
function queueFilmThumbnail(){
 if(filmThumbnailTimer||filmThumbnailBusy||page!=='editor'||window.videoTracking?.ownsTimeline())return;
 filmThumbnailTimer=setTimeout(async()=>{
  filmThumbnailTimer=null;
  if(page!=='editor'||window.videoTracking?.ownsTimeline())return;
  if(editor.opening||editor.approving){queueFilmThumbnail();return;}
  const {top,bottom}=$('.filmstrip').getBoundingClientRect();
  const button=[...$('#filmstrip').children].find(candidate=>{
   const image=candidate.querySelector('img');
   if(!image||image.hasAttribute('src')||image.dataset.thumbnailFailed)return false;
   const rect=candidate.getBoundingClientRect();
   return rect.bottom>=top-80&&rect.top<=bottom+80;
  });
  if(!button)return;
  const root=state.project?.root,image=button.querySelector('img');
  filmThumbnailBusy=true;
  try{
   const asset=await api.asset(button.dataset.name,160);
   if(image.isConnected&&state.project?.root===root&&!image.hasAttribute('src'))image.src=asset.url;
  }catch{image.dataset.thumbnailFailed='1';}
  finally{filmThumbnailBusy=false;queueFilmThumbnail();}
 },75);
}
$('.filmstrip').addEventListener('scroll',queueFilmThumbnail,{passive:true});
function update(next){
 const projectChanged=state.project?.root!==next.project?.root;
 if(projectChanged){
  validationSelection=null;
  clearValidationVideo();
  items=[];paging={page:0,pages:1};
  for(const id of ['filmstrip','gallery','trained-models','train-model','predict-model','validate-model'])$('#'+id).replaceChildren();
  trainedRecords=[];renderExportModelSelect([]);
 }
 const previous=state;state=next;window.artifactManager?.syncRoot();window.canvasNavigation?.syncRoot();syncRemovalPreference();window.datasetTools?.sync();document.documentElement.dataset.theme=next.resolvedTheme||'dark';
 if(projectChanged)loadSavedSplitSettings(next.project?.root);
 document.querySelectorAll('button[data-theme]').forEach(b=>b.classList.toggle('selected',b.dataset.theme===next.theme));
 $('#engine-state').textContent=next.ready?'本地引擎就绪':'启动本地引擎…';$('#engine-dot').classList.toggle('ready',!!next.ready);
 $('#notice').hidden=!next.error;$('#notice-text').textContent=next.error||'';
 const project=next.project,c=project?.counts||{total:0,checked:0,draft:0};
 $('#sidebar-project').textContent=project?.name||'选择或新建项目';$('#sidebar-task').textContent=taskNames[project?.task]||'支持五种视觉任务';
 $('#crumb-project').textContent=project?.name||'工作台';$('#project-title').textContent=project?.name||'从一组图片开始';$('#project-subtitle').textContent=project?'点击“导入数据”追加图片或视频，标注审核后即可训练。':'选择任务、定义类别，然后直接在画布中标注。';
 $('#sidebar-count').textContent=c.total;$('#count-total').textContent=c.total;$('#count-checked').textContent=c.checked;$('#count-draft').textContent=c.draft;$('#count-pending').textContent=Math.max(0,c.total-c.checked-c.draft);$('#task-tag').textContent=taskNames[project?.task]||'尚未打开项目';$('#project-path').textContent=project?.root||'';
 $('#mode').value=project?.mode||'manual';document.querySelectorAll('[data-flow]').forEach(b=>b.classList.toggle('selected',b.dataset.flow===(project?.mode||'manual')));
 $('#training-ready').textContent=project?c.checked+' / '+c.total+' 张已审核': '请先建立项目并标注图片';$('#training-task').textContent=project?taskNames[project.task]+' · '+project.classes.join('、'):'';
 // The split belongs to the dataset, so it previews on the data page too.
 if(page==='train'||page==='data')refreshSplitPreview();
 const info=next.training_info&&next.training_info.project===project?.root?next.training_info:{status:'idle',logs:[]};const running=['starting','training'].includes(info.status);
 state.validationInfo=next.validation_info;state.trainingInfo=info;
 $('#training-status').textContent=trainingPending?'准备已审核数据快照…':({idle:'尚未开始',starting:info.initialization_message||'正在启动训练进程…',training:'训练中',completed:'训练完成',failed:'训练失败',stopped:'已停止'}[info.status]||info.status);
 $('#training-run').textContent=info.error||info.run||'';
 const used=info.dataset_counts;
 $('#training-used-split').textContent=used?`本次训练使用 · 训练集 ${used.train} 张 · 验证集 ${used.val} 张 · 测试集 ${used.test||0} 张（未划分独立测试集）`:'本次训练使用 · 开始训练后显示实际数据数量';
 renderTrainingProgress(info);
 $('#training-used-options').textContent=info.batch?`本次配置 · Batch ${info.batch} · ${info.epochs} 轮`:'';
 const logs=$('#training-log');const auto=$('#training-autoscroll').checked;const logText=info.logs?.join('\n')||'训练开始后在这里显示真实日志。';
 // Replacing the whole text on every poll would fight the user's scrolling, so
 // only touch the DOM when the log content changes, even after its length cap.
 if(logText!==lastTrainingLog||info.run!==lastTrainingLogRun){
  lastTrainingLog=logText;lastTrainingLogRun=info.run;
  const atEnd=logs.scrollTop+logs.clientHeight>=logs.scrollHeight-30;
  logs.textContent=logText;
  if(auto||atEnd)logs.scrollTop=logs.scrollHeight;
 }
 updateTrainingStart();$('#train-stop').disabled=!running;syncTrainingConvert();
 renderValidation(next.validation_info,project);
 renderExport(next);
 $('#predict-start').disabled=!!next.predicting||!!next.native_training||running||!next.ready||!project;$('#predict-stop').disabled=!next.predicting;$('#predict-status').textContent=next.predicting?'正在生成全部图片候选…':({idle:'尚未生成候选',completed:'候选已生成，请进入人工审查',failed:'预标注失败，请查看日志中的原因',stopped:'已停止，已生成的候选仍保留'}[next.prediction_status]||'尚未生成候选');$('#predict-log').textContent=next.prediction_log||'';
 const pk=JSON.stringify([project?.root,project?.classes,project?.template]);if(pk!==projectKey){projectKey=pk;editor.setProject(project);modelKey='';refreshModels();}
 const key=JSON.stringify([project?.root,c.total,c.checked,c.draft,next.predicting,Math.round((window.devicePixelRatio||1)*10)]);if(key!==galleryKey){galleryKey=key;loadImages();}
 // results.csv grows every epoch, so poll it while training runs to keep the
 // meter and the loss/mAP numbers live instead of frozen until the end.
 if(running&&!trainingPoll){refreshTrainingResources();trainingPoll=setInterval(()=>{refreshTrainingResults();refreshTrainingResources();},2500);}
 if(!running&&trainingPoll){clearInterval(trainingPoll);trainingPoll=null;refreshTrainingResults();}
 if(previous.predicting&&!next.predicting){galleryKey='';loadImages();if(editor.name&&!editor.dirty){const name=editor.name,root=state.project?.root;rpc('load_annotation',{name}).then(label=>{if(editor.name!==name||state.project?.root!==root||editor.dirty)return;editor.proposal=label.proposal;editor.candidate();editor.render();}).catch(e=>toast(e.message));}}
 if(previous.training_info?.status!==info.status&&info.status==='completed'){modelKey='';refreshModels();refreshTrainingResults(true);toast('训练完成，已显示训练结果；可点“转换这个模型”直接导出。');}
 if(previous.training_info?.status!==info.status&&info.status==='failed')refreshTrainingResults();
 if(previous.validation_info?.status!==next.validation_info?.status&&next.validation_info?.status==='completed'){refreshValidationPlots();toast('验证完成，右侧显示评估指标。');}
 window.maixcam?.sync();
}
function addOption(select,value,label){const option=new Option(label,value);select.add(option);return option;}

/* ---------- training progress, results and the validation page ---------- */

let trainingHistory=null;
// Ultralytics writes one results.csv row per epoch; the rendered log holds the
// rest of the story (environment, errors) but no numbers when verbose is off.
function trainingProgress(info){
 const latest=trainingHistory?.latest;
 const total=Number(info.epochs)||0;
 if(info.run&&latest?.run!==String(info.run).split(/[\\/]/).pop())return null;
 if(!latest||!latest.rows.length)return null;
 const columns=latest.columns;
 const index=name=>columns.findIndex(column=>column===name);
 const last=latest.rows[latest.rows.length-1];
 const value=name=>{const at=index(name);return at<0?null:Number(last[at]);};
 const at=index('epoch');
 const epoch=at<0?latest.rows.length:Number(last[at])||latest.rows.length;
 const watch=[
  ['train/box_loss','box_loss'],['train/cls_loss','cls_loss'],['train/dfl_loss','dfl_loss'],
  ['train/seg_loss','seg_loss'],['train/pose_loss','pose_loss'],['train/kobj_loss','kobj_loss'],
  ['metrics/precision(B)','precision(B)'],['metrics/recall(B)','recall(B)'],
  ['metrics/mAP50(B)','mAP50'],['metrics/mAP50-95(B)','mAP50-95'],
  ['metrics/precision(M)','precision(M)'],['metrics/mAP50(M)','mask mAP50'],['metrics/mAP50-95(M)','mask mAP50-95'],
  ['metrics/precision(P)','precision(P)'],['metrics/mAP50(P)','pose mAP50'],['metrics/mAP50-95(P)','pose mAP50-95'],
  ['metrics/accuracy_top1','top1_acc'],['metrics/accuracy_top5','top5_acc']
 ];
 const metrics=watch.map(([name,label])=>[label,value(name)]).filter(([,number])=>number!==null&&Number.isFinite(number));
 return {epoch,total:total||epoch,rows:latest.rows.length,metrics,run:latest.run};
}
function renderTrainingProgress(info){
 const lines=info.logs||[],block=$('#training-progress');
 const parsed=trainingProgress(info);
 const running=['starting','training'].includes(info.status);
 const show=running||!!parsed||['completed','stopped','failed'].includes(info.status);
 block.hidden=!show;
 if(!show)return;
 const progress=info.progress,total=Number(progress?.epochs)||Number(info.epochs)||parsed?.total||0;
 const epoch=Number(progress?.epoch)||parsed?.epoch||0;
 const completed=Number(progress?.completed??parsed?.epoch??0);
 const ratio=info.status==='completed'?1:total?Math.max(0,Math.min(.999,completed/total)):0;
 $('#training-progress-fill').style.width=(ratio*100).toFixed(1)+'%';
 const bar=$('#training-progress-bar');bar.setAttribute('aria-valuenow',String(Math.round(ratio*100)));
 // Completed runs have no live progress, so the meter describes the newest
 // recorded run instead of pretending training is happening right now.
 $('#training-progress-text').textContent=running
  ?(epoch?`第 ${epoch} / ${total||'?'} 轮 · ${(ratio*100).toFixed(1)}%${progress?.batch?` · 本轮 ${progress.batch} / ${progress.batches} 批`:''}${progress?.phase==='validating'?' · 正在验证本轮结果':''}`:'正在准备第一轮…')
  :info.status==='completed'?`训练完成 · 100% · 实际完成 ${Math.floor(completed)} / ${total||'?'} 轮${completed<total?'（提前结束）':''}`
  :['failed','stopped'].includes(info.status)?`${info.status==='failed'?'训练失败':'训练已停止'} · 停在 ${(ratio*100).toFixed(1)}%`
  :(parsed?`最近一次训练：共 ${parsed.rows} 轮，展示第 ${epoch} 轮指标（${parsed.run}）`:'等待训练开始');
 const now=Date.now()/1000,end=info.finished_at||now,elapsed=info.started_at?Math.max(0,end-info.started_at):null;
 const remaining=progress?.eta_seconds==null?null:Math.max(0,Number(progress.eta_seconds)-Math.max(0,now-Number(progress.updated_at||now)));
 $('#training-eta').textContent=running
  ?(remaining>0?`预计剩余 ${trainingDuration(remaining)} · 预计完成 ${new Date((now+remaining)*1000).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})}（按设定轮数估算，早停可能提前）`:(progress&&completed>=total?'正在完成最终验证和模型保存…':progress?.eta_seconds!=null?'预计完成时间：正在根据实际速度更新…':'预计完成时间：完成首轮后估算'))
  :'';
 $('#training-elapsed').textContent=elapsed===null?'':`已用时 ${trainingDuration(elapsed)}`;
 const strip=$('#training-metrics');strip.replaceChildren();
 for(const [label,number] of parsed?.metrics||[]){
  const cell=document.createElement('div');const strong=document.createElement('strong');const span=document.createElement('span');
  // CSV headers keep Ultralytics' English names (mAP50, mAP50-95, box_loss...).
  strong.textContent=/mAP|acc/i.test(label)?(number*100).toFixed(2)+'%':number.toFixed(4);
  span.textContent=label;cell.append(strong,span);strip.append(cell);
 }
}
function trainingDuration(seconds){
 const value=Math.max(0,Math.ceil(seconds)),hours=Math.floor(value/3600),minutes=Math.floor(value%3600/60),secs=value%60;
 return (hours?hours+'小时 ':'')+(minutes?minutes+'分 ':'')+secs+'秒';
}
let plotRequest=0,trainingPoll=null,splitKey='';
async function refreshTrainingResults(force){
 const wrap=$('#training-results'),grid=$('#training-plots');
 if(!state.project){wrap.hidden=true;trainingHistory=null;return;}
 const token=++plotRequest,projectRoot=state.project.root;
 let payload={plots:[],history:[],latest:null};
 try{payload=await api.trainingPlots();}catch{payload={plots:[],history:[],latest:null};}
 if(token!==plotRequest||state.project?.root!==projectRoot)return;
 trainingHistory=payload;
 const signature=JSON.stringify([projectRoot,(payload.plots||[]).map(entry=>entry.relative)]);
 if(force||signature!==grid.dataset.signature){
  grid.dataset.signature=signature;
  grid.replaceChildren();
  for(const plot of payload.plots||[]){
   const button=document.createElement('button');
   button.type='button';button.className='plot-card';button.title='点击查看大图：'+plot.name;
   const image=document.createElement('img');image.alt=plot.name;image.loading='lazy';
   const caption=document.createElement('span');caption.textContent=plotLabel(plot.name);
   button.append(image,caption);
   button.onclick=()=>openPlot(plot.relative,plotLabel(plot.name));
   grid.append(button);
   api.resultImage(plot.relative,900).then(asset=>{if(image.isConnected&&state.project?.root===projectRoot&&asset?.url)image.src=asset.url;}).catch(()=>{button.remove();});
  }
 }
 wrap.hidden=!(payload.plots||[]).length;
 $('#training-results-note').textContent=payload.run?('来自 '+payload.run):'';
 // Repaint the meter now that real epoch numbers are available.
 const info=state.trainingInfo||{status:'idle',logs:[]};
 renderTrainingProgress(info);
}
function plotLabel(name){
 const clean=String(name).replace(/\.(png|jpe?g)$/i,'');
 const table={'results':'训练曲线','confusion_matrix':'混淆矩阵','confusion_matrix_normalized':'归一化混淆矩阵','PR_curve':'精确率-召回率曲线','F1_curve':'F1 曲线','P_curve':'精确率曲线','R_curve':'召回率曲线','val_batch0_pred':'验证集预测示例','val_batch0_labels':'验证集真实标注','val_batch1_pred':'预测示例 2','val_batch2_pred':'预测示例 3'};
 // Pose and segmentation runs prefix the curves with their task name.
 const key=clean.replace(/^(Box|Pose|Seg|Obb|Cls)/,'');
 const prefix=key===clean?'':clean.slice(0,clean.length-key.length);
 return (prefix?prefix+' ':'')+(table[key]||key||clean);
}
function openPlot(relative,title){
 const dialog=$('#plot-dialog');$('#plot-title').textContent=title;
 const image=$('#plot-image');image.removeAttribute('src');
 dialog.showModal();
 api.resultImage(relative,1600).then(asset=>{if(asset?.url){image.src=asset.url;$('#plot-error').textContent='';}}).catch(error=>{$('#plot-error').textContent=error.message;});
}
function validationFor(info,project){
 if(!info)return {status:'idle',logs:[]};
 if(!project)return {status:'idle',logs:[]};
 if(info.project&&info.project!==project.root)return {status:'idle',logs:[]};
 return info;
}
let validationSelection=null,validationHistoryToken=0,lastTrainingLog,lastTrainingLogRun;
function renderValidation(info,project){
 const current=validationFor(info,project);
 const running=['starting','running'].includes(current.status);
 const selected=validationSelection;
 const historical=selected&&selected.id!==current.id;
 $('#validate-status').textContent=historical?'历史验证结果':({idle:'尚未运行',starting:'正在准备',running:'验证中',completed:'验证完成',failed:'验证失败',stopped:'已停止'}[current.status]||'尚未运行');
 $('#validate-run').textContent=historical?[selected.id,selected.source_label].filter(Boolean).join(' · '):(current.error||current.run||'');
 const metrics=$('#validate-metrics');metrics.replaceChildren();
 const values=selected?.metrics??(current.status==='completed'?current.metrics:null);
 if(values)for(const [name,value] of Object.entries(values)){
  if(name==='任务')continue;
  const cell=document.createElement('div');const strong=document.createElement('strong');const label=document.createElement('span');
  // Only 0–1 ratios become percentages; counts stay counts (a folder with 6
  // pictures must not read as "600.00%").
  const isRatio=/mAP|精确率|召回率|准确率|IOU/i.test(name)&&typeof value==='number'&&value<=1;
  if(typeof value!=='number')strong.textContent=String(value);
  else if(isRatio)strong.textContent=(value*100).toFixed(2)+'%';
  else if(Number.isInteger(value))strong.textContent=String(value);
  else strong.textContent=value.toFixed(2);
  label.textContent=name;cell.append(strong,label);metrics.append(cell);
 }
 const logs=$('#validate-log');const auto=$('#validate-autoscroll').checked;const atEnd=logs.scrollTop+logs.clientHeight>=logs.scrollHeight-30;
 logs.textContent=historical?'当前查看历史记录。':current.logs?.length?current.logs.join('\n'):'验证开始后在这里显示真实日志。';
 if(auto||atEnd)logs.scrollTop=logs.scrollHeight;
 $('#validate-start').disabled=running||!state.ready||!project||!$('#validate-model').value||['starting','training'].includes(state.trainingInfo?.status);
 $('#validate-stop').disabled=!running;
}
async function refreshValidationPlots(){
 if(!state.project){clearValidationVideo();$('#validate-plots-wrap').hidden=true;$('#validate-history-wrap').hidden=true;return;}
 const projectRoot=state.project.root,token=++validationHistoryToken;
 const records=await api.validationHistory().catch(()=>[]);
 if(state.project?.root!==projectRoot||token!==validationHistoryToken)return;
 const history=$('#validate-history'),wrap=$('#validate-history-wrap');
 history.replaceChildren();
 wrap.hidden=!records.length;
 window.artifactManager?.validationRecords(records);
 for(const record of records){
  const row=document.createElement('div');row.className='history-row';
  const when=document.createElement('span');when.textContent=(record.at||record.id)+' · '+(record.weights?record.weights.split(/[\\/]/).pop():'');
  const score=document.createElement('strong');
  const metrics=record.metrics||{};
  const headline=metrics['mAP@0.5']??metrics['掩膜 mAP@0.5']??metrics['关键点 mAP@0.5']??metrics['旋转框 mAP@0.5']??metrics['Top-1 准确率'];
  score.textContent=headline!=null?('mAP/准确率 '+(headline*100).toFixed(1)+'%'):'—';
  const open=document.createElement('button');open.type='button';open.className='text-button';open.textContent=record.video?'播放结果视频':'查看结果图';
  open.onclick=()=>{validationSelection=record;renderValidation(state.validationInfo,state.project);showValidationPlots(record);};
  row.append(when,score,open);window.artifactManager?.decorateValidation(row,record);history.append(row);
 }
 const current=validationFor(state.validationInfo,state.project);
 validationSelection=validationSelection&&records.find(record=>record.id===validationSelection.id)||null;
 if(!validationSelection&&current.status==='idle')validationSelection=records[0]||null;
 renderValidation(state.validationInfo,state.project);
 showValidationPlots(validationSelection||(current.status==='completed'?records.find(record=>record.id===current.id):null));
}
let validationVideoToken=0;
function clearValidationVideo(){
 ++validationVideoToken;const video=$('#validation-video');video.pause();video.removeAttribute('src');video.load();$('#validation-video-wrap').hidden=true;
}
async function showValidationVideo(record){
 if(!record?.video){clearValidationVideo();return;}
 const token=++validationVideoToken,root=state.project?.root,video=$('#validation-video');
 try{
  const asset=await api.resultVideo('validation/'+record.id+'/'+record.video);
  if(token!==validationVideoToken||root!==state.project?.root)return;
  if(video.getAttribute('src')!==asset.url){video.pause();video.src=asset.url;video.load();}
  $('#validation-video-wrap').hidden=false;$('#validation-video-note').textContent='逐帧模型预测 · 可暂停、拖动进度和全屏查看 · 结果视频不含原音轨';
 }catch(error){if(token===validationVideoToken){clearValidationVideo();toast('结果视频读取失败：'+error.message);}}
}
async function showValidationPlots(record){
 showValidationVideo(record);
 const wrap=$('#validate-plots-wrap'),grid=$('#validate-plots');
 const names=Array.isArray(record?.plots)?record.plots.map(entry=>typeof entry==='string'?entry:entry.name):[];
 if(!names.length){grid.replaceChildren();wrap.hidden=true;return;}
 grid.replaceChildren();wrap.hidden=false;
 for(const name of names){
  const relative='validation/'+record.id+'/'+name;
  const button=document.createElement('button');button.type='button';button.className='plot-card';button.title='点击查看大图：'+name;
  const image=document.createElement('img');image.alt=name;image.loading='lazy';
  const caption=document.createElement('span');caption.textContent=plotLabel(name);
  button.append(image,caption);button.onclick=()=>openPlot(relative,plotLabel(name));
  grid.append(button);
  api.resultImage(relative,900).then(asset=>{if(asset?.url)image.src=asset.url;}).catch(()=>{button.remove();});
 }
}

// Weights picked from disk are the only source that can sit outside this project,
// so they are remembered here and kept selectable across project switches.
const localWeightPaths=new Set();
let trainedRecords=[];
function shortPath(value){return String(value??'').split(/[\\/]/).filter(Boolean).slice(-3).join('/');}
// Deleted project weights must leave the conversion dropdown too, even when the
// user had opened them from the model manager (they are not project run records).
window.forgetExportWeights=paths=>{for(const path of paths||[])if(path)localWeightPaths.delete(path);};
// One entry point for "convert this model": the trained-model rows, the training
// page shortcut and the local picker all land on the conversion page with the
// weights already selected.
async function convertWeights(weights){
 if(!weights){toast('还没有可转换的模型：请先训练，或在转换页选择本地 PT 权重。');return;}
 const select=$('#export-model');
 if(!trainedRecords.some(record=>record.weights===weights))localWeightPaths.add(weights);
 await go('export');
 if(![...select.options].some(option=>option.value===weights))addOption(select,weights,shortPath(weights)+' · 项目模型');
 select.value=weights;
 exportSourceKey='';
 refreshExportSource();
 renderExport(state);
}
function syncTrainingConvert(){
 const info=state.trainingInfo||{};
 const weights=window.ExportScope?.runWeights(trainedRecords,info.status==='completed'?info.run:null);
 const running=['starting','training'].includes(info.status);
 $('#training-convert').disabled=!weights||running;
 $('#training-convert').textContent=info.status==='completed'&&info.run?'转换这个模型':'转换最新模型';
 $('#training-convert').title=running?'训练进行中，完成后再转换':weights?('把 '+shortPath(weights)+' 带到“模型转换与量化”'):'训练完成后可以转换这次的 best.pt';
}
function renderExportModelSelect(records){
 const select=$('#export-model'),kept=select.value,keptOption=[...select.options].find(o=>o.value===kept&&o.value);
 select.replaceChildren();
 for(const record of records)addOption(select,record.weights,(window.ExportScope?.runLabel(record.name)||record.name)+' · 本项目模型');
 if(keptOption&&localWeightPaths.has(kept)&&!records.some(record=>record.weights===kept))select.add(keptOption);
 if(kept&&[...select.options].some(o=>o.value===kept))select.value=kept;
 if(![...select.options].some(o=>o.value)){const prompt=addOption(select,'','请选择本地 PT 权重（.pt）');prompt.disabled=true;}
}
async function refreshModels(){
 if(!state.project){trainedRecords=[];renderExportModelSelect([]);renderExport(state);syncTrainingConvert();return;}
 const generation=++modelGeneration,task=state.project?.task||'detect',context=JSON.stringify([state.project?.root,task]);
 const [records,catalog]=await Promise.all([api.models(),rpc('training_model_catalog')]);if(generation!==modelGeneration||context!==JSON.stringify([state.project?.root,state.project?.task||'detect']))return;
 trainedRecords=records;syncTrainingConvert();
 const sameContext=modelsContext===context;modelsContext=context;
 const suffix={detect:'',segment:'-seg',pose:'-pose',obb:'-obb',classify:'-cls'}[task];
 const key=JSON.stringify([state.project?.root,task,records,catalog]);if(key===modelKey)return;modelKey=key;
 for(const id of ['#train-model','#predict-model']){const select=$(id),previous=sameContext?select.value:'',existing=[...select.options].find(o=>o.value===previous);select.replaceChildren();const customPose=task==='pose'&&state.project.template?.preset!=='coco17';if(id==='#predict-model'&&customPose){const prompt=addOption(select,'','请选择骨点匹配的本地或已训练模型');prompt.disabled=true;}else for(const base of ['yolov8n','yolov8s','yolo11n','yolo11s','yolo26n'])addOption(select,base+suffix+'.pt',base+suffix+(catalog.find(item=>item.name===base+suffix+'.pt')?.local?' · 已缓存，可离线使用':' · 未缓存，需联网下载')+(task==='pose'?' · 人体预训练':''));for(const record of records)addOption(select,record.weights,(window.ExportScope?.runLabel(record.name)||record.name)+' · 本项目模型');if(existing&&previous&&![...select.options].some(o=>o.value===previous))select.add(existing);if([...select.options].some(o=>o.value===previous))select.value=previous;}
 // Validation compares project models against the frozen split; only this
 // project's own trained weights make sense there.
 const validate=$('#validate-model'),kept=sameContext?validate.value:'';
 const previousOption=[...validate.options].find(option=>option.value===kept&&kept);
 validate.replaceChildren();
 const prompt=addOption(validate,'',records.length?'请选择要验证的模型':'请选择本项目模型或本地权重');
 prompt.disabled=true;
 for(const record of records)addOption(validate,record.weights,record.name+' · 本项目模型');
 if(previousOption&&localWeightPaths.has(kept)&&!records.some(record=>record.weights===kept))validate.add(previousOption);
 validate.value=kept&&[...validate.options].some(option=>option.value===kept)?kept:kept?'':records[0]?.weights||'';
 renderValidation(state.validationInfo,state.project);
 renderExportModelSelect(records);renderExport(state);
 const list=$('#trained-models');list.replaceChildren();if(!records.length){const p=document.createElement('p');p.className='muted';p.textContent='训练完成后，best.pt 会出现在这里。';list.append(p);}
 for(const record of records){const row=document.createElement('div');row.className='model-row';const name=document.createElement('span');name.textContent=window.ExportScope?.runLabel(record.name)||record.name;name.title=record.name+' · '+record.weights;const use=document.createElement('button');use.textContent='用于预标注';use.onclick=async()=>{$('#predict-model').value=record.weights;await rpc('mode',{mode:'trained'});go('models');};const convert=document.createElement('button');convert.textContent='转换 / 量化';convert.onclick=()=>convertWeights(record.weights);row.append(name,use,convert);window.artifactManager?.decorateTrained(row,record);list.append(row);}
}
async function localWeights(select){
 const path=await api.choose('weights');
 if(!path)return;
 localWeightPaths.add(path);
 const element=$(select),existing=[...element.options].find(option=>option.value===path);
 if(!existing)addOption(element,path,path.split(/[\\/]/).pop()+' · 本地权重');
 element.value=path;
}
function chooseTask(task){newTask=task;newShape=(taskShapes[task]||taskShapes.detect)[0].id;document.querySelectorAll('[data-task]').forEach(b=>b.classList.toggle('selected',b.dataset.task===task));$('#new-task-hint').textContent=taskHints[task];$('#new-pose-fields').hidden=task!=='pose';if(task==='pose'&&['目标','person','dog'].includes($('#new-classes').value))$('#new-classes').value=$('#new-preset').value==='dog'?'dog':'person';renderShapes();}
function renderShapes(){
 const choices=taskShapes[newTask]||taskShapes.detect,row=$('#shape-picker');
 row.replaceChildren();
 for(const choice of choices){
  const button=document.createElement('button');
  button.type='button';button.dataset.shape=choice.id;button.className=choice.id===newShape?'selected':'';
  button.innerHTML=(window.workflowIcon?.(choice.icon)||'')+'<b>'+choice.name+'</b>';
  button.onclick=()=>{newShape=choice.id;renderShapes();};
  row.append(button);
 }
 const picked=choices.find(choice=>choice.id===newShape)||choices[0];
 $('#new-shape-hint').textContent=picked.hint;
 // Classification has exactly one shape, so the whole step is collapsed and the
 // remaining steps renumber to stay sequential.
 const showShape=choices.length>1;
 $('#new-shape-row').hidden=!showShape;
 $('#step-classes').firstElementChild.textContent=showShape?'3':'2';
 // Detection uses the plain detector for boxes, but a rotated box needs the OBB
 // task and a polygon needs segmentation, so the task follows the shape.
 const implied={rotation:'obb',polygon:newTask==='detect'?'segment':newTask,brush:'segment',circle:newTask==='segment'?'segment':newTask};
 const impliedTask=implied[picked.id];
 const note=$('#new-shape-task');
 if(note){
  const changed=impliedTask&&impliedTask!==newTask;
  note.hidden=!changed;
  if(changed)note.textContent='“'+picked.name+'”会用'+taskNames[impliedTask]+'方式训练，创建后项目任务自动为'+taskNames[impliedTask]+'。';
 }
}
async function showNew(task='detect'){await editor.settleEdits();chooseTask(task);$('#project-error').textContent='';if(!projectsHome){const defaults=await api.defaults();projectsHome=defaults.projects;}if(!newRootEdited)$('#new-root').value=projectsHome+'/'+($('#new-name').value.trim().replace(/[\\/:*?"<>|]/g,'_')||'我的项目');$('#project-dialog').showModal();}
async function openProject(){try{await editor.settleEdits();const path=await api.choose('project');if(path){await editor.settleEdits();await rpc('open_project',{path});await go('data');}}catch(e){toast(e.message);}}
const pending=new Option('待审核（含未标注）','pending');$('#image-filter').add(pending);
document.querySelectorAll('[data-window]').forEach(b=>b.onclick=()=>api.window(b.dataset.window));
// Only the theme buttons, never the root element: <html> also carries a
// data-theme attribute, and attaching the handler to it made every click in the
// app re-apply a theme — which read as "picking dark snaps back to light".
document.querySelectorAll('button[data-theme]').forEach(b=>b.onclick=()=>api.theme(b.dataset.theme));
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page));
document.querySelectorAll('[data-flow]').forEach(b=>b.onclick=async()=>{try{if(!state.project){await showNew();return;}await editor.settleEdits();await rpc('mode',{mode:b.dataset.flow});await go({manual:'editor',pretrained:'models',trained:'train'}[b.dataset.flow]);}catch(e){toast(e.message);}});
$('#mode').onchange=async()=>{const mode=$('#mode').value;try{if(!state.project){await showNew();return;}await editor.settleEdits();await rpc('mode',{mode});await go({manual:'editor',pretrained:'models',trained:'train'}[mode]);}catch(e){toast(e.message);}};
for(const id of ['#new-project','#new-project-main'])$(id).onclick=()=>showNew().catch(e=>toast(e.message));
for(const id of ['#open-project','#open-project-main'])$(id).onclick=openProject;
$('#close-project-dialog').onclick=()=>$('#project-dialog').close();
document.querySelectorAll('[data-task]').forEach(b=>b.onclick=()=>chooseTask(b.dataset.task));
$('#new-name').oninput=()=>{if(!newRootEdited)$('#new-root').value=projectsHome+'/'+($('#new-name').value.trim().replace(/[\\/:*?"<>|]/g,'_')||'我的项目');};
$('#new-root').oninput=()=>newRootEdited=true;
$('#choose-root').onclick=async()=>{const path=await api.choose('root');if(path){$('#new-root').value=path;newRootEdited=true;}};
$('#new-preset').onchange=()=>{$('#custom-template').hidden=$('#new-preset').value!=='custom';if(['目标','person','dog'].includes($('#new-classes').value))$('#new-classes').value=$('#new-preset').value==='dog'?'dog':'person';};
function pairs(text){return text.trim()?text.split(/[,，]/).filter(s=>s.trim()).map(s=>{const match=s.trim().match(/^(\d+)\s*-\s*(\d+)$/);if(!match)throw new Error('连接或对称请使用编号，例如 1-2, 2-3');return [Number(match[1])-1,Number(match[2])-1];}):[];}
$('#project-form').onsubmit=async e=>{
 e.preventDefault();$('#project-error').textContent='';$('#create-project').disabled=true;$('#create-project').textContent='正在创建…';
 try{
  await editor.settleEdits();
  const args={name:$('#new-name').value.trim(),task:newTask,classes:$('#new-classes').value.split(/[,，\n]/).map(s=>s.trim()).filter(Boolean),root:$('#new-root').value.trim(),preset:$('#new-preset').value};
  if(newTask==='pose'&&args.preset==='custom')args.template={points:$('#new-points').value.split('\n').map(s=>s.trim()).filter(Boolean),edges:pairs($('#new-edges').value),pairs:pairs($('#new-pairs').value)};
  await rpc('create_project',args);$('#project-dialog').close();await api.state().then(update);paging.page=0;galleryKey='';$('#image-filter').value='all';$('#image-search').value='';await loadImages();
  if(!window.videoTracking?.createdProject())await go('data');
  toast('空项目已创建，点击“导入数据”添加图片或视频。');
 }catch(error){$('#project-error').textContent=error.message;}
 finally{$('#create-project').disabled=false;$('#create-project').textContent='创建项目';}
};
$('#add-class').onclick=()=>{if(!state.project)return toast('请先建立项目。');$('#text-value').value='';$('#text-error').textContent='';$('#text-dialog').showModal();};
$('#auto-approve').checked=true;
$('#text-cancel').onclick=()=>$('#text-dialog').close();
$('#text-form').onsubmit=async e=>{e.preventDefault();try{const name=$('#text-value').value.trim();await rpc('add_class',{name});await api.state().then(update);editor.activeClass=name;$('#active-class').value=name;$('#text-dialog').close();toast('已追加类别：'+name);}catch(error){$('#text-error').textContent=error.message;}};
$('#image-filter').onchange=()=>{paging.page=0;loadImages();};$('#image-search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{paging.page=0;loadImages();},250);};$('#refresh-images').onclick=()=>{loadImages();refreshSplitPreview(true);};
$('#prev-page').onclick=()=>{paging.page--;loadImages();};$('#next-page').onclick=()=>{paging.page++;loadImages();};$('#page-size').onchange=()=>{paging.page=0;loadImages();};$('#editor-prev').onclick=()=>navigate(-1);$('#editor-next').onclick=()=>navigate(1);
for(const id of ['#split-mode','#split-ratio','#split-count','#split-seed','#split-grouped'])$(id).onchange=()=>refreshSplitPreview();
$('#training-split-refresh').onclick=()=>refreshSplitPreview(true);
function splitArgs(){return {split_mode:$('#split-mode').value,split_ratio:Number($('#split-ratio').value),split_count:Number($('#split-count').value),split_seed:Number($('#split-seed').value),split_grouped:$('#split-grouped').checked};}
// The state publisher runs about once a second, so this must stay idempotent: an
// earlier "newest call wins" guard rejected every write because each update
// bumped the counter while the previous response was still in flight.
let splitPending=null;
let splitRevision=0,splitResult=null;
let splitSettingsVersion=0,splitSettingsPending=false;
async function loadSavedSplitSettings(root){
 const version=++splitSettingsVersion;
 splitSettingsPending=!!root;
 const defaults={mode:'ratio',ratio:20,count:1,seed:42,grouped:false};
 const controls=['mode','ratio','count','seed','grouped'];
 for(const key of controls)$('#split-'+key).disabled=!!root;
 const saved=root?await rpc('project_split_settings').catch(()=>null):null;
 if(version!==splitSettingsVersion||state.project?.root!==root)return;
 const settings={...defaults,...saved};
 for(const key of controls){
  const input=$('#split-'+key);
  if(key==='grouped')input.checked=settings.grouped;else input.value=String(settings[key]);
  input.disabled=false;
 }
 splitSettingsPending=false;
 invalidateSplitPreview();
 if(page==='data'||page==='train')refreshSplitPreview();
}
function invalidateSplitPreview(){splitRevision++;splitKey='';splitResult=null;}
function splitPreviewKey(){return JSON.stringify([state.project?.root,state.project?.counts,splitArgs(),splitRevision]);}
function updateTrainingStart(){
 const project=state.project,info=state.training_info&&state.training_info.project===project?.root?state.training_info:{};
 const pending=splitSettingsPending||splitKey!==splitPreviewKey()||!splitResult;
 const validating=['starting','running'].includes(state.validation_info?.status);
 const reason=!project?'请先打开项目。':!state.ready?'等待本地引擎就绪。':validating?'请先完成或停止模型验证。':pending?'正在计算划分，请稍候。':!splitResult.ready?(splitResult.reason||'请检查已审核图片数量和划分设置。'):splitResult.training_ready===false?splitResult.training_reason:'';
 $('#train-start').disabled=trainingPending||['starting','training'].includes(info.status)||!!reason;
 $('#train-start').title=reason;
}
function showSplitPreview(text,title=''){
 $('#split-summary').textContent=text;$('#split-summary').title=title;
 $('#training-split-summary').textContent='当前数据预计划分 · '+text;
 $('#training-split-summary').title=title;
 for(const id of ['#split-details','#training-split-details']){$(id).textContent=title;$(id).hidden=!title;}
 updateTrainingStart();
}
function describeSplitPreview(preview){
 const grouped=preview.settings?.grouped!==false;
 const summary=[`训练集 ${preview.train} 张`,`验证集 ${preview.val} 张`,`已审核 ${preview.images} 张`];
 if(grouped&&Number.isInteger(preview.groups))summary.push(`独立组 ${preview.groups} 组`);
 const details=[];
 if(!preview.ready)details.push(preview.reason||'至少需要 2 张可用于划分的已审核图片。');
 if(preview.training_ready===false&&preview.training_reason)details.push(preview.training_reason);
 if(grouped&&preview.video_groups>0)details.push(`同源视频组 ${preview.video_groups} 组`);
 if(preview.similar_groups>0)details.push(`已识别重复或近重复组 ${preview.similar_groups} 组`);
 for(const warning of preview.warnings||[])if(warning&&!details.includes(warning))details.push(warning);
 return {text:(preview.ready&&preview.training_ready!==false?'':'无法开始训练 · ')+summary.join(' · '),details:details.length?details.map(text=>text.replace(/[。；]+$/,'')).join('。')+'。':''};
}
async function refreshSplitPreview(force=false){
 if(force===true)invalidateSplitPreview();
 if(!state.project){splitKey='';splitResult=null;showSplitPreview('尚未打开项目');return;}
 if(!state.ready)return;
 const key=splitPreviewKey();
 if(key===splitKey)return;
 if(splitPending?.key===key)return splitPending.promise;
 showSplitPreview('正在计算当前已审核数据…');
 const operation=(async()=>{
 try{
  const preview=await rpc('split_preview',splitArgs());
  if(!state.project||splitPreviewKey()!==key)return;
  splitKey=key;splitResult=preview;
  const description=describeSplitPreview(preview);showSplitPreview(description.text,description.details);
 }catch(error){if(splitPreviewKey()===key)showSplitPreview('划分检查失败',error.message+'；点击“重新检查划分”或数据页的“刷新”后重试。');}
 })();
 splitPending={key,promise:operation};
 try{await operation;}finally{if(splitPending?.promise===operation)splitPending=null;}
}
// Persist only validated values so a partially edited input never becomes a default.
for(const name of ['batch','epochs']){
 const input=$('#train-'+name),key='training-'+name;
 try{const saved=localStorage.getItem(key);if(saved!==null){const value=Number(saved);if(Number.isInteger(value)&&value>=Number(input.min)&&value<=Number(input.max))input.value=String(value);}}catch{}
 input.addEventListener('change',()=>{if(input.value!==''&&input.checkValidity()){try{localStorage.setItem(key,input.value);}catch{}}});
}
let resourceRequestPending=false;
async function refreshTrainingResources(){
 if(resourceRequestPending)return;
 resourceRequestPending=true;
 try{
  const sample=await api.trainingResources(),strip=$('#training-resources');
  const gib=bytes=>(bytes/1024**3).toFixed(1)+' GB';
  const cells=[['系统内存',gib(sample.memory.used)+' / '+gib(sample.memory.total)+' · '+sample.memory.percent.toFixed(0)+'%']];
  for(const gpu of sample.gpus){
   cells.push(['GPU '+gpu.index+' · '+gpu.name,gpu.utilization===null?'利用率暂不可用':gpu.utilization+'%']);
   cells.push(['GPU '+gpu.index+' 显存',gpu.usedMiB===null||gpu.totalMiB===null?'暂不可用':(gpu.usedMiB/1024).toFixed(1)+' / '+(gpu.totalMiB/1024).toFixed(1)+' GB · '+(gpu.usedMiB/Math.max(1,gpu.totalMiB)*100).toFixed(0)+'%']);
  }
  strip.replaceChildren();
  for(const [label,value] of cells){const cell=document.createElement('div'),strong=document.createElement('strong'),span=document.createElement('span');strong.textContent=value;span.textContent=label;cell.append(strong,span);strip.append(cell);}
  $('#training-resources-note').textContent='整机占用 · '+new Date(sample.sampledAt).toLocaleTimeString('zh-CN')+' 更新 · 训练期间每 2.5 秒刷新'+(sample.gpuError?' · '+sample.gpuError:'');
 }catch{$('#training-resources-note').textContent='资源数据暂不可用，下次刷新时重试。';}
 finally{resourceRequestPending=false;}
}
$('#training-form').onsubmit=async e=>{e.preventDefault();for(const name of ['batch','epochs']){const input=$('#train-'+name);if(!input.value||!input.checkValidity()){input.reportValidity();toast(name==='batch'?'每批图片数请输入 1–512 的整数。':'训练轮数请输入 1–10000 的整数。');return;}try{localStorage.setItem('training-'+name,input.value);}catch{}}trainingPending=true;$('#train-start').disabled=true;$('#training-status').textContent='准备已审核数据快照…';try{await editor.settleEdits();const args={model:$('#train-model').value,allow_download:$('#train-allow-download').checked,initialization:$('#train-initialization').value,device:$('#train-device').value,lr0:Number($('#train-lr0').value),optimizer:$('#train-optimizer').value,amp:$('#train-amp').checked};for(const name of ['epochs','batch','imgsz','workers','patience'])args[name]=Number($('#train-'+name).value);for(const [id,key] of [['lrf','lrf'],['weight-decay','weight_decay'],['momentum','momentum'],['mosaic','mosaic'],['mixup','mixup'],['scale','scale'],['translate','translate'],['fliplr','fliplr'],['hsv-h','hsv_h'],['hsv-s','hsv_s'],['hsv-v','hsv_v']])args[key]=Number($('#train-'+id).value);Object.assign(args,splitArgs());await rpc('start_training',args);toast('训练任务已提交，正在加载初始权重；进度请查看训练状态和日志。');}catch(error){toast(error.message);}finally{trainingPending=false;api.state().then(update);}};
$('#train-stop').onclick=async()=>{if(confirm('停止当前训练？已保存的检查点会保留。'))try{await rpc('stop_training');}catch(e){toast(e.message);}};
$('#predict-form').onsubmit=async e=>{e.preventDefault();try{await editor.settleEdits();await rpc('predict',{weights:$('#predict-model').value,device:$('#predict-device').value,confidence:Number($('#predict-confidence').value),aliases:$('#predict-aliases').value});toast('已启动批量预标注，结果作为候选保存。');}catch(error){toast(error.message);}};
$('#predict-stop').onclick=()=>rpc('stop_predict').catch(e=>toast(e.message));
$('#predict-local').onclick=()=>localWeights('#predict-model');$('#train-local').onclick=()=>localWeights('#train-model');$('#validate-local').onclick=async()=>{await localWeights('#validate-model');renderValidation(state.validationInfo,state.project);};
$('#train-initialization').onchange=()=>{const scratch=$('#train-initialization').value==='scratch';$('#train-allow-download').disabled=scratch;$('#train-local').disabled=scratch;};
$('#refresh-models').onclick=()=>{modelKey='';refreshModels();};$('#open-results').onclick=()=>api.results();
$('#training-convert').onclick=async()=>{
 const info=state.trainingInfo||{};
 await convertWeights(window.ExportScope?.runWeights(trainedRecords,info.status==='completed'?info.run:null));
};
$('#training-clear').onclick=()=>{$('#training-log').textContent='（已清空显示，磁盘上的训练日志不受影响。）';};
$('#training-autoscroll').onchange=()=>{if($('#training-autoscroll').checked){const logs=$('#training-log');logs.scrollTop=logs.scrollHeight;}};
// Shared by the form and by the toolbar, so validation can also be started
// without going through a submit event.
async function runValidation(){
 await editor.settleEdits();
 const source=$('#validate-source').value;
 if(source!=='frozen'&&!$('#validate-path').value.trim())throw new Error('请先选择要验证的文件夹、图片或视频。');
 const args={weights:$('#validate-model').value,device:$('#validate-device').value,batch:Number($('#validate-batch').value),plots:$('#validate-plots-toggle').checked,source};
 if(source!=='frozen')Object.assign(args,{imgsz:Number($('#validate-imgsz').value),confidence:Number($('#validate-confidence').value),iou:Number($('#validate-iou').value),custom_path:$('#validate-path').value.trim(),video_step:Number($('#validate-step').value)});
 const result=await rpc('start_validation',args);
 validationSelection=null;
 if(state.validationInfo?.id!==result.id)state.validationInfo={...result,project:state.project.root,status:'starting'};
 renderValidation(state.validationInfo,state.project);
 showValidationPlots(null);
 refreshValidationPlots();
 return result;
}
$('#validate-form').onsubmit=async e=>{
 e.preventDefault();
 try{
  await runValidation();
  toast('验证已启动，'+(($('#validate-source').value==='frozen')?'完成后显示 mAP 等指标。':'完成后显示检出统计与预测图。'));
 }catch(error){toast(error.message);}
 finally{api.state().then(update);}
};
$('#validate-start').onclick=e=>{e.preventDefault();$('#validate-form').requestSubmit();};
// Switching the validation target shows only the inputs it needs.
function syncValidationFields(){
 const source=$('#validate-source').value;
 $('#validate-path-row').hidden=source==='frozen';
 $('#validate-step-row').hidden=source!=='video';
 for(const key of ['imgsz','confidence','iou']){
  const input=$('#validate-'+key);
  input.disabled=source==='frozen';input.closest('label').hidden=input.disabled;
 }
 $('#validate-path').placeholder={folder:'选择包含图片的文件夹',image:'选择一张图片',video:'选择一个视频文件'}[source]||'';
}
$('#validate-source').onchange=()=>{
 syncValidationFields();
 $('#validate-path').value='';
};
syncValidationFields();
$('#validate-model').onchange=()=>renderValidation(state.validationInfo,state.project);
$('#validate-choose').onclick=async()=>{
 const source=$('#validate-source').value;
 if(source==='folder'){const path=await api.choose('source');if(path)$('#validate-path').value=path;return;}
 const path=await api.choose(source==='video'?'video':'image');if(path)$('#validate-path').value=path;
};
$('#validate-stop').onclick=async()=>{if(confirm('停止当前验证？'))try{await rpc('stop_validation');}catch(e){toast(e.message);}};
$('#validate-refresh').onclick=()=>{refreshValidationPlots();refreshTrainingResults(true);};
$('#plot-close').onclick=()=>$('#plot-dialog').close();
// Explain the alias format using the classes the selected model actually knows.
$('#predict-alias-help').onclick=async()=>{
 const weights=$('#predict-model').value;const box=$('#predict-alias-preview');box.hidden=false;
 if(!weights){box.textContent='请先选择一个模型，再查看它的类别名。';return;}
 box.textContent='正在读取模型类别名…';
 try{
  const names=await rpc('model_classes',{weights});
  const project=state.project?.classes||[];
  const suggested=names.slice(0,6).map(name=>name+'='+(project.includes(name)?name:project[0]||'你的类别名')).join('; ');
  box.textContent='模型类别名：'+names.join('、')+'。项目类别：'+project.join('、')+'。同名会自动对应；需要改名时按这样填写：'+suggested;
 }catch(error){box.textContent='读取失败：'+error.message;}
};
$('#pose-settings').onclick=()=>{const t=state.project?.template;if(t)toast((t.display||t.points).map((name,i)=>(i+1)+'. '+name).join('；'));};
$('#retry').onclick=()=>api.retry();$('#logs').onclick=()=>api.logs();

/* ---------- plain-language help for the confusing parameters ---------- */
const HELP={
 exportFormat:{title:'模型格式怎么选',body:()=>[
  ['当前模型与转换目标',$('#export-source-info').textContent+'\n'+$('#export-target-info').textContent],
  ['格式是什么','格式决定模型交给什么软件读取。训练得到的 .pt 是原模型文件；转换格式类似把文档另存成另一种文件类型，不会重新训练模型，也不会自动提高识别能力。'],
  ['ONNX（推荐）','导出 .onnx 文件，多种推理软件支持。第一次使用可先选 ONNX + FP32，确认目标软件支持后，再考虑压缩。'],
  ['TorchScript','导出 .torchscript 文件，主要交给使用 PyTorch 的程序。对接程序明确要求时再选，本页只支持 FP32。'],
  ['原模型会怎样','原始 PT 权重保留。新模型和转换记录另存到 exports 目录：打开项目时在项目内，没打开项目时在工作台数据目录。']
 ]},
 exportPrecision:{title:'计算精度是什么',body:()=>[
  ['当前模型与转换目标',$('#export-source-info').textContent+'\n'+$('#export-target-info').textContent],
  ['精度不等于准确率','这里的精度是存储和计算模型数字的方式，不是识别准确率，也不是转换进度。压缩可减小体积，识别效果可能变化，运行速度取决于设备。'],
  ['FP32 · 标准精度','32 位浮点数。适合先跑通转换与使用流程，无需校准图片。原权重若已是 FP16，转为 FP32 也不能找回之前舍去的数值细节。'],
  ['FP16 · 半精度','16 位浮点数。模型通常更小，适合支持半精度的显卡和推理软件，普通 CPU 不一定兼容；无需校准图片。'],
  ['INT8 · 量化压缩','把部分计算压缩成 8 位整数。需要真实图片帮助软件确定数字范围，通常更省空间；完成后需要检查识别效果。选 INT8 后，点击校准图片旁的 ! 查看步骤。'],
  ['当前类型如何判断','页面读取当前 PT 文件中实际浮点权重和缓冲区的数据类型。混合类型会一起列出；读不到会显示未知，不会根据 .pt 后缀猜成 FP32。这里显示的是文件存储类型，运行时可能使用其他精度。']
 ]},
 exportCalibration:{title:'转成 INT8，图片怎么校准',body:()=>[
  ['校准是什么','校准的是模型的数字范围，不是给图片改颜色、画框或重新训练。软件让原模型看一批真实图片，统计中间计算结果的范围，再用这些范围生成 INT8 模型。'],
  ['第一步 · 准备图片','单独准备一个文件夹，放至少约 100 张有代表性的真实训练图片，覆盖部署时的类别、光照、背景、距离和目标大小。可以有子文件夹；不用画框、标骨点或准备标签文件。不要拿最终测试集来校准。'],
  ['第二步 · 选择目录','目标格式选 ONNX，计算精度选 INT8。点击“校准图片文件夹”旁的“选择”，选刚才的目录；“最多校准图片数”默认 100，会按路径排序后等距抽样。请先选好有代表性的图片。'],
  ['第三步 · 点击开始转换','软件会自动读取图片并进行匹配模型的缩放、补边或裁剪。无需你手工改图或写命令。日志中出现“校准：图片路径”表示正在使用该图片，完成后生成 model-int8.onnx。'],
  ['第四步 · 检查效果','拿未用于校准的真实验证图片，对比原模型和 INT8 模型的漏检、误检及速度。当前模型验证页面只接收 PT，INT8 ONNX 需要在支持 ONNX 的目标推理软件中检查。转换成功仅表示文件生成并通过基本检查。'],
  ['图片少或效果下降怎么办','少量图片可以测试流程，但不能证明量化准确率。效果下降时，先补充缺失的光照、类别和场景，调整代表性图片后重新转换；也可以改用 FP32，或设备支持时尝试 FP16。']
 ]},
 split:{title:'训练 / 验证划分',body:[
  ['为什么要划分','模型只有在没见过的图片上才知道自己行不行。所以已审核的图片会被分成两部分：大部分用来“学”（训练集），留一小部分不参与学习，只用来打分（验证集）。'],
  ['划分方式','按比例或按数量设置验证集目标，默认按图片划分。完全相同的图片始终放在同一侧。可勾选整组划分，将已识别的同源视频和近重复图片也分在同一侧。'],
  ['验证集比例 %','填 20 表示目标为已审核图片的 20%，范围 5–50%。开启整组划分或沿用已有划分时，实际比例可能偏离目标。'],
  ['验证集目标数量','设置希望用于验证的图片数。开启整组划分或沿用已有划分时，实际数量可能偏离目标。'],
  ['划分随机种子','相同数据、分组规则和设置给出可重复划分。改比例、数量或种子会重新划分；重新划分后要在同一划分上重跑基线和改进模型，才能直接比较。'],
  ['什么时候冻结','点“开始训练”时固定划分。之后补审图片默认进入训练集；开启整组划分时继承同组归属。修改划分设置会重新划分。'],
  ['旧划分冲突','若旧划分或新增图片把同一个组连接到了训练与验证两侧，会显示冲突并阻止训练。调整划分比例、数量或种子后重新划分，并重新运行基线实验。'],
  ['近重复检查的范围','仅在开启整组划分时检查已知视频来源和近重复图片；相似检查不能覆盖所有场景。']
 ]},
 train:{title:'训练参数',body:[
  ['运行设备 device','cpu 用处理器，慢但不挑环境；0 用第一块 NVIDIA 显卡，快。写 0 就必须有可用的 CUDA 驱动。'],
  ['训练轮数 epochs','整个训练集被完整学几遍。100 是常用起点；数据少时 50–200 都行，有早停不会白跑。'],
  ['每批图片 batch','一次同时处理几张图。显存不足就调小（2 或 4），显存富裕可以调大以加快训练。'],
  ['图片尺寸 imgsz','训练时把图片缩放到多大。640 是 YOLO 默认值；小目标多可以调到 960 或 1280，但更吃显存。'],
  ['初始学习率 lr0','每次更新模型时迈的步子大小。0.01 是 SGD 的常用值；太大容易不收敛，太小则学得很慢。'],
  ['优化器 optimizer','决定怎么根据误差调整权重。SGD 通用稳定；Adam/AdamW 在小数据上有时收敛更快；auto 交给 Ultralytics 选择优化器，并使用它选出的初始学习率和动量。'],
  ['最终学习率系数 lrf','学习率在训练结束时降到初始值的多少倍。0.01 表示最后降到 1%。'],
  ['权重衰减 weight_decay','抑制模型把训练集“背下来”。数值越大，正则化越强。'],
  ['动量 momentum','沿用上一步的方向，让训练更平稳、少抖动。'],
  ['Mosaic mosaic','把 4 张图拼成 1 张来训练，明显提升小目标与遮挡的鲁棒性。想关掉填 0。'],
  ['MixUp mixup','把两张图按透明度叠加，属于更强的增强，通常只在数据很少时开一点。'],
  ['随机缩放 scale','随机放大缩小图片，模拟远近变化。0.5 表示最多缩放 ±50%。'],
  ['随机平移 translate','随机上下左右移动图片，模拟位置偏移。0.1 表示最多平移 ±10%。'],
  ['左右翻转 fliplr','一半概率左右镜像。有左右之分的任务（例如姿态的左右手）不能乱开；本项目在姿态且未设置左右配对时会自动关闭。'],
  ['HSV 色调/饱和度/明度 hsv_h / hsv_s / hsv_v','在色调、饱和度、明暗上做随机扰动，模拟不同光照。'],
  ['早停轮数 patience','连续这么多轮没有提升就提前停止，避免白跑和过拟合。'],
  ['数据增强要不要动','数据多且真实时保持默认即可；样本很少、或现场光照与尺度差异大时再有针对性地加大。参数名与 Ultralytics 一致，可在训练结果的 args.yaml 里复核。']
 ]},
 validate:{title:'模型验证',body:[
  ['验证在做什么','拿一份模型没学过的数据跑一遍，算出 mAP、精确率、召回率，并生成混淆矩阵和预测示例，判断模型到底能不能用。'],
  ['和训练时的区别','训练里的验证是顺带打分；这里是拿固定数据独立复测，方便比较不同权重、不同轮数的模型。'],
  ['验证对象怎么选','· 训练时冻结的验证集：使用所选权重对应的快照和训练评估参数。\n· 自选文件夹：把别的项目或新拍的图片复制一份进来当测试集，原文件不动。\n· 单张图片：快速看一张图的预测效果。\n· 视频：逐帧预测并生成带标记的可播放视频，支持暂停和拖动进度；截图间隔只影响结果截图，视频不含原音轨。'],
  ['指标怎么看','mAP50 越高越好；mAP50-95 更严格，会把框的贴合程度也算进去。精确率高说明误报少，召回率高说明漏检少，两者常此消彼长，按任务取舍。'],
  ['置信度阈值 conf','自选图片、文件夹或视频预测时的最低置信度，默认 0.25。冻结集评估沿用训练验证的阈值。'],
  ['IoU 阈值 iou','判定“两个框是同一个目标”的重叠比例门槛，默认 0.7。重叠超过这个比例就只保留分数最高的那个（非极大值抑制）。\n· 目标密集、互相遮挡（人群、货架）：调到 0.4~0.6，避免把挨在一起的目标合并掉。\n· 目标大而稀疏：保持 0.7 或略高。\n它只影响去重，不改变模型本身；换一个 IoU 复测指标就会变，所以两次对比请用同一个值。'],
  ['注意','验证结果只写入项目的 validation 目录，不会改动任何标注；本次使用的 conf 与 iou 会记录在结果里，方便对比两次验证。']
 ]},
 iou:{title:'IoU 阈值是什么',body:[
  ['一句话','判定“两个框指的是同一个目标”的重叠比例门槛，默认 0.7。'],
  ['它管什么','模型一次会吐出很多重叠的框。IoU 超过阈值的那些被认为是同一个目标，只保留分数最高的一个（非极大值抑制）。它只负责去重，不改变模型本身。'],
  ['调高会怎样','0.8~0.95：更容忍重叠，框更多更密。目标挨得近时容易一个目标留好几个框。'],
  ['调低会怎样','0.3~0.5：合并更激进，框更干净。但人群、货架、密集小目标可能被误合并，召回率下降。'],
  ['怎么选','默认 0.7 适合大多数情况。目标密集或遮挡严重就试 0.5 左右；目标大而稀疏可保持 0.7 以上。'],
  ['注意','换一个 IoU，指标数字就会变。比较两次验证结果时请固定在同一个值。本次验证用的 conf 与 iou 会写进结果文件。']
 ]},
 confidence:{title:'置信度阈值是什么',body:[
  ['一句话','模型认为“这里确实有目标”的最低把握，默认 0.25。低于这个分数的框会被丢掉。'],
  ['调高会怎样','0.5 以上：只留下很确定的框，误报少，但漏检变多。'],
  ['调低会怎样','0.1 左右：框更多、漏检少，但误报和重复框增加。'],
  ['和 IoU 的区别','置信度管“这个框要不要”，IoU 管“这几个框是不是同一个”。两者独立，都会影响最终看到的结果。'],
  ['怎么选','评估模型真实水平时保持默认 0.25，方便和别人或论文对比；实际部署时再按“宁可误报还是宁可漏检”调整。']
 ]},
 aliases:{title:'类别映射怎么写',body:[
  ['什么时候需要','模型的类别名和你的项目类别名不一样时才要填。名字完全一样会自动对应，留空即可。'],
  ['格式','模型类别名=项目类别名，多组之间用分号 ;（中文分号；也行）隔开。等号两边不要写逗号。'],
  ['示例','模型认 cat、dog，你的项目叫 猫、狗，就填：cat=猫; dog=狗'],
  ['怎么知道模型有哪些类别','点旁边的“查看模型类别名”，会读取权重里内置的类别名，并给出可以直接粘贴的建议。']
 ]}
};
function openHelp(key){
 const entry=HELP[key];
 if(!entry)return;
 $('#help-title').textContent=entry.title;
 const body=$('#help-body');body.replaceChildren();
 for(const [heading,text] of (typeof entry.body==='function'?entry.body():entry.body)){
  const card=document.createElement('div');card.className='help-card';
  const title=document.createElement('strong');title.textContent=heading;
  const paragraph=document.createElement('p');paragraph.textContent=text;
  card.append(title,paragraph);body.append(card);
 }
 $('#help-dialog').showModal();
}
document.querySelectorAll('[data-help]').forEach(button=>{
 button.onclick=event=>{event.preventDefault();event.stopPropagation();openHelp(button.dataset.help);};
});
$('#help-close').onclick=()=>$('#help-dialog').close();

let exportPending=false,exportSourceGeneration=0,exportSourceKey='';
async function refreshExportSource(){
 const weights=$('#export-model').value,root=state.project?.root,key=JSON.stringify([root,weights]);
 if(key===exportSourceKey)return;
 exportSourceKey=key;const generation=++exportSourceGeneration;
 const label=$('#export-source-info');
 if(!weights){label.textContent='当前模型：尚未选择 PT 权重。';return;}
 label.textContent='当前模型：正在读取 PT 权重的实际存储精度…';
 try{
  const info=await rpc('model_info',{weights});
  if(generation!==exportSourceGeneration||weights!==$('#export-model').value||root!==state.project?.root)return;
  label.textContent='当前模型：'+shortPath(weights)+' · '+info.format+' · '+info.precision+(info.mixed?'（混合存储）':'')+'；这是文件存储精度。';
 }catch(error){if(generation===exportSourceGeneration){exportSourceKey='';label.textContent='当前模型：PT（.pt） · 精度未知；'+error.message;}}
}
// A conversion belongs either to the open project or, without one, to the
// workbench profile. Both are reported in export_info; only show the matching one.
function exportResult(next){
 const info=next.export_info;
 if(!info||!window.ExportScope?.matches(info,next.project?.root))return {status:'idle',logs:[]};
 return info;
}
function renderExport(next){
 const info=exportResult(next);
 const busy=['starting','running'].includes(info.status);
 $('#export-status').textContent=info.status==='completed'&&info.target==='maixcam'?'MaixCAM '+(info.family_label?info.family_label+' ':'')+'ONNX 检查通过，下一步到 MaixHub 量化':({idle:'尚未运行',starting:'正在准备转换',running:'正在转换 / 量化',completed:'转换完成',failed:'转换失败，请查看日志',stopped:'已停止，未完成文件请勿部署'}[info.status]||info.status);
 $('#export-output').textContent=info.output||'';
 const logs=$('#export-log'),text=(info.logs||[]).join('\n');
 if(logs.textContent!==text){logs.textContent=text;logs.scrollTop=logs.scrollHeight;}
 $('#export-start').disabled=exportPending||busy||!next.ready||!$('#export-model').value;
 $('#export-stop').disabled=!busy;
 $('#export-folder').disabled=!next.ready;
}
function exportSettings(){
 const maixcam=$('#export-mode').value==='maixcam';
 $('#export-format').disabled=maixcam;
 if(maixcam)$('#export-format').value='onnx';
 const torch=$('#export-format').value==='torchscript',precision=$('#export-precision');
 for(const option of precision.options)option.disabled=(torch||maixcam)&&option.value!=='fp32';
 if(torch||maixcam)precision.value='fp32';
 precision.disabled=maixcam;
 $('#export-maixcam-size').hidden=!maixcam;$('#export-square-size').hidden=maixcam;
 $('#export-imgsz').disabled=maixcam;
 for(const id of ['export-height','export-width']){$('#'+id).disabled=!maixcam;$('#'+id).required=maixcam;}
 const int8=precision.value==='int8';
 $('#export-calibration-fields').hidden=!int8;
 $('#export-calibration').required=int8;$('#export-calibration-limit').disabled=!int8;
 $('#export-target-info').textContent='转换目标：'+(torch?'TorchScript（.torchscript）':'ONNX（.onnx）')+' · '+precision.value.toUpperCase()+(int8?' · 需要校准图片':' · 无需校准图片');
 $('#export-hint').textContent='格式和精度要按最终运行模型的软件、设备来选。文件转换完成后，请用真实图片检查识别效果，再比较速度；模型变小不代表一定更快。';
 if(maixcam){
  $('#export-target-info').textContent='转换目标：MaixCAM / Pro · ONNX FP32 · '+$('#export-width').value+' × '+$('#export-height').value+'（宽 × 高） · YOLOv5u / YOLOv8 / YOLO11 / YOLO26 检测';
  $('#export-hint').textContent='支持 YOLOv5u、YOLOv8、YOLO11、YOLO26 的目标检测权重，导出时按实际网络结构识别版本；旧版 ultralytics/yolov5 不支持。默认 320×224，两边须为 32 的倍数。导出后检查输入尺寸、输出结构和一次 CPU 推理，并附使用说明与类别表。在 MaixHub 选择识别出的版本和实际板型，提供 20～100 张真实校准图片完成量化，下载 .mud 与 .cvimodel。当前不包含 MaixCAM2 适配。';
 }
}
for(const id of ['export-mode','export-format','export-precision','export-height','export-width'])$('#'+id).onchange=exportSettings;exportSettings();
$('#export-model').onchange=()=>{refreshExportSource();renderExport(state);};
$('#export-local').onclick=async()=>{await localWeights('#export-model');refreshExportSource();renderExport(state);};
$('#export-choose-calibration').onclick=async()=>{const path=await api.choose('source');if(path)$('#export-calibration').value=path;};
$('#export-folder').onclick=()=>api.results('exports');
$('#export-stop').onclick=async()=>{try{await rpc('stop_export');}catch(error){toast(error.message);}};
$('#export-form').onsubmit=async event=>{
 event.preventDefault();if(exportPending)return;exportPending=true;renderExport(state);
 try{
  await editor.settleEdits();
  await rpc('start_export',{weights:$('#export-model').value,target:$('#export-mode').value,format:$('#export-format').value,precision:$('#export-precision').value,imgsz:$('#export-mode').value==='maixcam'?[Number($('#export-height').value),Number($('#export-width').value)]:Number($('#export-imgsz').value),calibration:$('#export-calibration').value.trim(),calibration_limit:Number($('#export-calibration-limit').value)});
  toast(state.project?'转换已启动，输出保存在项目 exports 目录。':'转换已启动，输出保存在工作台 exports 目录。');
 }catch(error){toast(error.message);}finally{exportPending=false;api.state().then(update);}
};

api.onState(update);api.state().then(update);
if(api.onBeforeClose)api.onBeforeClose(async()=>({draft:(editor.dirty||editor.pending.length)&&editor.data?{project:editor.project?.root,name:editor.name,annotation:structuredClone(editor.data),base_hash:editor.baseHash,pending:structuredClone(editor.pending)}:null}));
// Keep the desktop title bar operable while a project/category form is open.
const scrim=document.createElement('div');scrim.id='dialog-scrim';scrim.hidden=true;document.body.append(scrim);
for(const form of document.querySelectorAll('dialog')){
 form.showModal=function(){this.show();scrim.hidden=false;document.querySelector('main').inert=true;document.querySelector('.sidebar').inert=true;this.querySelector('input,button')?.focus();};
 form.addEventListener('close',()=>{const open=!!document.querySelector('dialog[open]');scrim.hidden=!open;document.querySelector('main').inert=open;document.querySelector('.sidebar').inert=open;});
}
// Shortcut reference uses the same dialog lifecycle as the other workbench forms.
let shortcutReturnFocus=null;
function showShortcutHelp(){
 if(document.querySelector('dialog[open]'))return;
 shortcutReturnFocus=document.activeElement;
 editor.space=false;
 $('#shortcut-dialog').showModal();
 $('#shortcut-dialog .shortcut-groups').scrollTop=0;
}
$('#shortcut-help').onclick=showShortcutHelp;
$('#shortcut-close').onclick=()=>$('#shortcut-dialog').close();
document.querySelectorAll('[data-shortcut-group]').forEach(button=>button.onclick=()=>{
 document.querySelectorAll('[data-shortcut-group]').forEach(tab=>tab.setAttribute('aria-pressed',String(tab===button)));
 document.querySelectorAll('.shortcut-groups section').forEach(section=>section.hidden=section.id!==button.dataset.shortcutGroup);
 $('#shortcut-dialog .shortcut-groups').scrollTop=0;
});
$('#shortcut-dialog').addEventListener('close',()=>{
 if(shortcutReturnFocus?.isConnected)shortcutReturnFocus.focus();
 shortcutReturnFocus=null;
});
document.addEventListener('keydown',event=>{
 if($('#shortcut-dialog').open){
  event.stopImmediatePropagation();
  if(event.key==='Escape'){event.preventDefault();$('#shortcut-dialog').close();}
  if(event.key==='Tab'){
   const buttons=[...$('#shortcut-dialog').querySelectorAll('button')];
   const next=buttons.indexOf(document.activeElement)+(event.shiftKey?-1:1);
   event.preventDefault();buttons[(next+buttons.length)%buttons.length].focus();
  }
  return;
 }
 if(event.key==='F1'&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey&&!event.isComposing){
  event.preventDefault();event.stopImmediatePropagation();
  if(!event.repeat)showShortcutHelp();
 }
},true);
document.addEventListener('keydown',event=>{if(event.key==='Escape'){const form=document.querySelector('dialog[open]');if(form)form.close();}});
/* Global shortcuts. Editor-local keys (V/R/1-9/Ctrl+S/Ctrl+Z) live in
   editor.js; these cover page switching and working through the image list. */
document.addEventListener('keydown',event=>{
 if(event.defaultPrevented)return;
 const typing=/INPUT|TEXTAREA|SELECT/.test(event.target.tagName)||event.target.isContentEditable;
 const dialogOpen=!!document.querySelector('dialog[open]');
 const meta=event.ctrlKey||event.metaKey;
 if(meta&&!event.shiftKey&&!typing&&!dialogOpen){
  const map={'1':'data','2':'editor','3':'models','4':'review','5':'train','6':'validate'};
  if(map[event.key]){event.preventDefault();go(map[event.key]);return;}
 }
 if(typing||dialogOpen)return;
 const onEditor=page==='editor';
 const onList=page==='data';
 if(!onEditor&&!onList)return;
 // ↑/↓ and PageUp/PageDown walk the images; Home/End jump to the ends.
 if(onEditor){
  if(event.key==='ArrowUp'||event.key==='PageUp'){event.preventDefault();navigate(-1);return;}
  if(event.key==='ArrowDown'||event.key==='PageDown'){event.preventDefault();navigate(1);return;}
  if(event.key==='Home'){event.preventDefault();jumpTo('first');return;}
  if(event.key==='End'){event.preventDefault();jumpTo('last');return;}
  if(event.key==='Enter'){event.preventDefault();if(!event.repeat)editor.approve();return;}
  if(meta&&event.key.toLowerCase()==='s'){event.preventDefault();editor.approve();return;}
 }
 if(onList){
  if(event.key==='+'||event.key==='='){event.preventDefault();showNew().catch(e=>toast(e.message));return;}
  if(event.key==='r'&&!meta){event.preventDefault();loadImages();return;}
 }
});
window.addEventListener('unhandledrejection',event=>{event.preventDefault();toast(event.reason?.message||String(event.reason));});

