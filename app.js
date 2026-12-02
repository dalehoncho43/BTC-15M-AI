const demo = [
 ["12:45","UP","64.2%","54¢","70¢","WIN"],["12:30","DOWN","61.7%","48¢","65¢","WIN"],
 ["12:15","UP","57.1%","53¢","67¢","LOSS"],["12:00","UP","72.4%","61¢","76¢","WIN"],
 ["11:45","DOWN","68.9%","56¢","72¢","WIN"],["11:30","DOWN","55.8%","51¢","64¢","LOSS"],
 ["11:15","UP","63.0%","58¢","71¢","WIN"],["11:00","UP","60.1%","55¢","68¢","WIN"]
];

function renderHistory(){
 const tb=document.querySelector("#history");
 tb.innerHTML=demo.map(r=>`<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td><td class="${r[5]==="WIN"?"green":"red"}">${r[5]}</td></tr>`).join("");
}
function renderChart(){
 const el=document.querySelector("#chartBars"); el.innerHTML="";
 for(let i=0;i<70;i++){const b=document.createElement("div");b.className="barx "+(Math.random()<.58?"win":"loss");b.style.height=(20+Math.random()*80)+"%";el.appendChild(b)}
}
function update(){
 const up=57.8, down=100-up, btc=59209, target=59250;
 document.querySelector("#btcPrice").textContent="$"+btc.toLocaleString();
 document.querySelector("#target").textContent="$"+target.toLocaleString();
 document.querySelector("#distance").textContent=(btc-target<0?"-$":"+$")+Math.abs(btc-target).toFixed(0)+" from target";
 document.querySelector("#upProb").textContent=up.toFixed(1)+"%";
 document.querySelector("#downProb").textContent=down.toFixed(1)+"%";
 document.querySelector("#probBar").style.width=up+"%";
 document.querySelector("#edge").textContent="+"+(up-54).toFixed(1)+"%";
}
function countdown(){
 const now=new Date(), sec=now.getMinutes()*60+now.getSeconds(), left=900-(sec%900);
 document.querySelector("#countdown").textContent=`${String(Math.floor(left/60)).padStart(2,"0")}:${String(left%60).padStart(2,"0")}`;
}
renderHistory(); renderChart(); update(); countdown(); setInterval(countdown,1000);
document.querySelector("#reset").onclick=()=>{renderHistory();renderChart()};
