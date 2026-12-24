import {useState,useEffect,useRef} from "react"
import JsBarcode from "jsbarcode"
import {Modal} from "./data"
export function Label({title,value}:{title:string,value:string}){
 const [open,show]=useState(false),image=useRef<SVGSVGElement>(null)
 useEffect(()=>{if(open&&image.current)JsBarcode(image.current,value,{format:"CODE128",height:60,width:1.7})},[open,value])
 return <><button className="link" onClick={()=>show(true)}>{title}</button>{open&&<Modal title={title} close={()=>show(false)}><div className="printlabel"><b>{title} · Training</b><svg style={{maxWidth:"100%"}} ref={image}/></div><button onClick={()=>window.print()}>Print barcode</button></Modal>}</>
}
