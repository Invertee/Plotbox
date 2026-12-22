title("Norwich — Five Pubs")
output({ lat: 52.6365, lng: 1.288, width: "12in", height: "10in", scale: "1:18000", tileZoom: 14 })
const base = view({ id: "norwich" }, "city-grain")
const pubs = [
  { name: "THE ROSEBERY", lat: 52.64436, lng: 1.29526 },
  { name: "THE BREWERY TAP", lat: 52.64342, lng: 1.30033 },
  { name: "THE LEOPARD", lat: 52.637246, lng: 1.299599 },
  { name: "THE SIR GARNET", lat: 52.62813, lng: 1.29285 },
  { name: "THE FAT CAT", lat: 52.63511, lng: 1.2756 }
]
pubs.forEach((p, i) => {
  const [x, y] = world.toPage({lat:p.lat, lng:p.lng})
  const room = areas.shape({ at: [x,y], circle: "4mm" })
  compose.mask({ name: "clear_" + i, from: room, occludes: [base] })
  draw({ id: "glass_" + i, from: lines.shape({ at:[x,y], points:[[-2,-2.7],[2,-2.7],[1.5,2.4],[-1.5,2.4],[-2,-2.7]], closed:false }), stroke:{color:"#a64729",width:"0.35mm"} })
  draw({ id: "beer_" + i, from: lines.shape({ at:[x,y], points:[[-1.75,-1],[1.75,-1]], closed:false }), stroke:{color:"#a64729",width:"0.3mm"} })
})
const points = features.geojson({type:"FeatureCollection",features:pubs.map(p=>({type:"Feature",properties:{name:p.name},geometry:{type:"Point",coordinates:[p.lng,p.lat]}}))})
const labels = modules.labels({from:points, size:"2.5mm", minSize:"2.5mm", marker:"3mm", padding:"1mm", upper:true})
compose.mask({ name:"label_clear", from:areas.grow(labels.area,"0.6mm"), occludes:[base] })
draw({ id:"pub_names", from:labels.lines, stroke:{color:"#a64729",width:"0.25mm"} })
