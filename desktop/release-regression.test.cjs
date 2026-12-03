const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'main.cjs'),'utf8');
const start=source.indexOf('const thumbnailCache=new Map();');
const end=source.indexOf("ipcMain.handle('desktop:images'",start);
let encodes=0;
const ctx={fs:{statSync:()=>({mtimeMs:123})},path,nativeImage:{createFromPath:location=>({isEmpty:()=>false,resize:()=>({toDataURL:()=>{encodes++;return location;}})})}};
vm.createContext(ctx);vm.runInContext(source.slice(start,end),ctx);
const tile={width:300,height:200};ctx.tile=tile;
const first=vm.runInContext("thumbnailFor('/project-a/images','same.png',tile)",ctx);
const second=vm.runInContext("thumbnailFor('/project-b/images','same.png',tile)",ctx);
assert.notEqual(first,second,'Projects with matching names and timestamps must not share thumbnails');
vm.runInContext("thumbnailFor('/project-a/images','same.png',tile)",ctx);
assert.equal(encodes,2,'A repeated request should use the cache');
console.log('Passed cross-project thumbnail and cache regression');

// Annotation canvas hides video controls; video route keeps frame navigation.
const workflow=fs.readFileSync(path.join(__dirname,'workflow-tools.js'),'utf8');
const nodes=new Map(),getNode=selector=>{if(!nodes.has(selector))nodes.set(selector,{value:'',max:0,disabled:false,hidden:false,textContent:'',insertBefore(){}});return nodes.get(selector);};
const videoContext={page:'video',window:{},state:{project:{root:'project-a'}},editor:{name:'clip-0.jpg'},$:getNode};
vm.createContext(videoContext);
vm.runInContext(workflow.slice(workflow.indexOf(' let sequences='),workflow.indexOf(' async function openFrame')),videoContext);
vm.runInContext("sequenceRoot='project-a';sequences=[{id:'clip',frames:[{name:'clip-0.jpg',frame:0,seconds:0},{name:'clip-1.jpg',frame:10,seconds:1}]}];syncTimeline()",videoContext);
assert.equal(getNode('#video-timeline').hidden,false);
assert.equal(getNode('#video-next').disabled,false);
assert.match(getNode('#video-time').textContent,/1\/2/);
videoContext.editor.name='cat_lying_010.jpg';vm.runInContext('syncTimeline()',videoContext);
assert.equal(getNode('#video-timeline').hidden,true,'Ordinary photos in a mixed project must hide the timeline');
assert.equal(getNode('#video-time').textContent,'');
assert.equal(getNode('#video-next').disabled,true);
assert.equal(vm.runInContext('sequence',videoContext),null,'Photo navigation must not retain a video sequence');
videoContext.editor.name='clip-1.jpg';vm.runInContext('syncTimeline()',videoContext);
assert.equal(getNode('#video-timeline').hidden,false);
assert.match(getNode('#video-time').textContent,/2\/2/);
videoContext.state.project.root='project-b';vm.runInContext('syncTimeline()',videoContext);
assert.equal(getNode('#video-timeline').hidden,true,'A sequence from another project must never appear');
videoContext.state.project.root='project-a';videoContext.editor.name=null;vm.runInContext('syncTimeline()',videoContext);
assert.equal(getNode('#video-timeline').hidden,true,'Clearing the canvas must clear the timeline');
videoContext.state.project.root='project-a';videoContext.editor.name='clip-0.jpg';videoContext.page='editor';vm.runInContext('syncTimeline()',videoContext);
assert.equal(getNode('#video-timeline').hidden,true,'Annotation canvas must hide the timeline even for video frames');
console.log('Passed canvas timeline hiding, video navigation and project isolation regression');

// Three overlapping refreshes must resolve to the committed destination page.
const studio=fs.readFileSync(path.join(__dirname,'studio.js'),'utf8');
const section=(from,to)=>studio.slice(studio.indexOf(from),studio.indexOf(to,studio.indexOf(from)+1));
function datasetPage(page){
 return {page,pages:2,total:30,items:Array.from({length:page?6:24},(_,i)=>({name:'img_'+(page*24+i)+'.png',status:'draft'}))};
}
const requests=[],opened=[],fields=new Map();
const race=vm.createContext({
 page:'editor',state:{project:{root:'test'}},paging:datasetPage(0),items:datasetPage(0).items,loadSequence:0,refreshPending:null,
 editor:{name:'img_23.png',prefetchImage:async()=>{}},window:{},renderFilmstrip(){},toast(){},
 openImage:async name=>{opened.push(name);race.editor.name=name;},
 $:key=>{if(!fields.has(key))fields.set(key,{value:''});return fields.get(key);},
 api:{images:args=>new Promise(resolve=>requests.push({args,resolve}))}
});
race.$('#image-filter').value='all';
race.$('#page-size').value='24';
vm.runInContext(section('function prepareDatasetNext(){','async function navigate(step){')+'\n'+section('async function loadImages(){','function setFilmMarker('),race);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 const save=race.prepareDatasetNext()();
 requests[0].resolve(datasetPage(0));
 await tick();
 assert.equal(requests[1].args.page,1);
 assert.equal(requests[1].args.thumbnails,false);
 const firstRefresh=race.loadImages();
 requests[1].resolve(datasetPage(1));
 await tick();
 const secondRefresh=race.loadImages();
 requests[2].resolve(datasetPage(1));
 await tick();
 assert.deepEqual(opened,[],'page navigation must wait for the newest refresh');
 requests[3].resolve(datasetPage(1));
 await Promise.all([save,firstRefresh,secondRefresh]);
 assert.deepEqual(opened,['img_24.png']);
 console.log('Passed save-and-next across three overlapping gallery refreshes');
})().catch(error=>{console.error(error);process.exitCode=1;});
