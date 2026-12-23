const assert=require('node:assert/strict'), OW=require('./model.js');
const day='2026-12-23', at='2026-12-23T09:00:00Z', rows=[OW.HEADER];
function add(id,patch){rows.push(['op'+rows.length,id,at,JSON.stringify(patch)]);}
add('room',{kind:'project',title:'End of the Line',area:'work',status:'dismissed',purchaseFolder:true,purchaseRemoved:false});
add('p',{title:'Polyfiller',area:'work',purchase:true,purchaseBought:false,purchaseGroup:'room',purchasePrice:6.5,tags:['DIY','Purchase'],status:'dismissed',plan:'',due:''});
add('repair',{title:'Fill the holes',area:'work',status:'waiting',blockedBy:'p',urgency:4});
add('want',{title:'Rivendell LEGO',area:'personal',purchase:true,status:'dismissed'});
let all=OW.fold(rows), find=id=>all.find(t=>t.id===id);
assert.equal(OW.purchaseFolders(all,'work')[0].title,'End of the Line');
assert.equal(OW.isPurchase(find('p')),true); assert.equal(find('p').purchasePrice,6.5);assert.deepEqual(find('p').tags,['DIY','Purchase']);
add(OW.TAGS_ID,{tagOption:{from:'DIY',to:'Repairs'}});all=OW.fold(rows);assert.deepEqual(find('p').tags,['Repairs','Purchase']);
assert.deepEqual(OW.sectionJobCounts(all),{work:1,home:0,personal:0});
assert(!OW.isToday(find('p'),day)); assert(!OW.archived(find('p'),day));
add('p',{purchaseBought:true});all=OW.fold(rows);assert(find('p').purchaseBought);assert(OW.isPurchase(find('p')));assert.equal(find('repair').blockedBy,'p');
add('want',{purchase:false,status:'open',plan:day});all=OW.fold(rows);
assert(OW.isToday(find('want'),day)); assert(!OW.isPurchase(find('want')));assert.equal(OW.sectionJobCounts(all).personal,1);
add('room',{purchaseRemoved:true});all=OW.fold(rows);assert.equal(OW.purchaseFolders(all,'work').length,0); assert.equal(find('p').purchaseGroup,'room');
add('room',{purchaseRemoved:false});all=OW.fold(rows);assert.equal(OW.purchaseFolders(all,'work').length,1);
console.log('Purchase fold, count exclusion, linked blocker ID, bought, scheduling, project delete/restore passed.');
