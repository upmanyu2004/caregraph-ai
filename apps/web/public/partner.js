(async()=>{
 const query=new URLSearchParams(location.search)
 history.replaceState(null,"","/partner.html")
 const text=document.querySelector("#result")
 try{
 const state=query.get("state"),code=query.get("code")
 const pending=JSON.parse(sessionStorage.getItem("cg_partner")||"{}")
 sessionStorage.removeItem("cg_partner")
 if(!code||!state||pending.state!==state||!Number.isInteger(pending.patient))throw Error()
 const r=await fetch("/api/partner/"+pending.patient,{method:"POST",headers:{"x-hospital":pending.site,"x-caregraph":"1","content-type":"application/json"},body:JSON.stringify({op:"confirm",state,code})})
 if(!r.ok)throw Error()
 const x=await r.json()
 text.textContent=x.status==="Matched"?"Partner identifier matches the requested local MRN. No records were imported.":"The partner identity could not be verified. No records were imported."
 }catch{text.textContent="Authorization failed or expired. Reopen the assigned chart to retry."}
})()
