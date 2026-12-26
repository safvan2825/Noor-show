export function SkyDetails() {
  return (
    <>
      <div className="deccan-shore" />
      <div className="meteor" />
      <div className="seabirds">
        {[[40,0,30],[5,38,17],[62,52,21],[22,78,18],[49,90,13]].map(([x,y,w],i) => (
          <svg key={i} viewBox="0 0 60 30" style={{left:x+'%',top:y+'%',width:w+'%',animationDelay:-i*1.3+'s'}}>
            <path d="M0 3Q18 1 30 15Q41 3 60 6Q44 8 34 19L36 22L29 20Q16 6 0 3" />
          </svg>
        ))}
      </div>
      {Array.from({length: 36}, (_, i) => (
        <i key={i} className="ember" style={{
          left: (i*37%99)+'%', top: (21+i*43%74)+'%',
          animationDuration: (7+i%8)+'s', animationDelay: -(i*3.71)+'s',
        }}/>
      ))}
    </>
  );
}
