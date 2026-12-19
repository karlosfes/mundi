import {test} from 'node:test'
import assert from 'node:assert/strict'
const disk=new Map()
let handler,reply
globalThis.spindle={
 userStorage:{
  exists:async(k,u)=>disk.has(u+'/'+k),
  read:async(k,u)=>disk.get(u+'/'+k),
  write:async(k,v,u)=>disk.set(u+'/'+k,v),
  delete:async(k,u)=>disk.delete(u+'/'+k)
 },
 characters:{list:async({userId,offset})=>({data:[{name:userId,id:offset}],total:2})},
 generate:{quiet:async({userId,messages})=>({content:userId+messages[0].content})},
 onFrontendMessage:f=>handler=f,
 sendToFrontend:(p,uid,o)=>{reply={...p,uid,...o}}
}
await import('./backend.js')
async function send(op,value,user='a'){
 await handler({request:'id',op,value},user,'tab')
 assert.equal(reply.uid,user)
 assert.equal(reply.frontendSessionId,'tab')
 return reply
}
test('only completed revisions are visible, isolated by user',async()=>{
 const v={session:'one',rev:0,i:0,n:2,data:'hello'}
 await send('write',v)
 assert.equal((await send('head')).value.rev,0)
 await send('write',{...v,i:1,data:'world'})
 assert.equal((await send('head')).value.rev,1)
 assert.equal((await send('head',null,'b')).value.rev,0)
 assert.equal((await send('part',{rev:1,i:1})).value,'world')
 assert.match((await send('write',v)).error,/Another session/)
 assert.ok((await send('part',{rev:1,i:1},'b')).error)
})
test('a concurrent writer cannot mix save chunks',async()=>{
 const v={session:'one',rev:1,i:0,n:2,data:'one'}
 await send('write',v)
 await send('write',{...v,session:'two'})
 assert.match((await send('write',{...v,i:1})).error,/interrupted/)
 assert.equal((await send('head')).value.rev,1)
})
test('library pagination and model calls use the sender',async()=>{
 assert.deepEqual((await send('cards',null,'b')).value,[{name:'b',id:0},{name:'b',id:1}])
 assert.equal((await send('generate',{messages:[{content:'!'}]})).value,'a!')
})

test('portrait lookup preserves the original bytes and requesting account', async () => {
    const data = Uint8Array.of(0, 255, 128, 1)
    spindle.images = {
        async readBinary(id, user) {
            assert.equal(id, 'portrait')
            assert.equal(user, 'b')
            return data
        }
    }
    const reply = await send('image', 'portrait', 'b')
    assert.equal(reply.value, Buffer.from(data).toString('base64'))
})

test('picker requests the small image URL for the current user', async()=>{
  spindle.images.get=async(id,options)=>{
    assert.deepEqual(options,{userId:'b',specificity:'sm'})
    return {url:'/api/v1/images/'+id+'?size=sm'}
  }
  const reply=await send('portraitUrl',{id:'abc',small:true},'b')
  assert.equal(reply.value.portraitUrl,'/api/v1/images/abc?size=sm')
})
