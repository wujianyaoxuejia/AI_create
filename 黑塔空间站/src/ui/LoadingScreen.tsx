interface LoadingScreenProps {
  progress: number
  done: boolean
}

export function LoadingScreen({ progress, done }: LoadingScreenProps) {
  return (
    <div className={`boot-screen${done ? ' is-done' : ''}`} aria-hidden={done}>
      <div className="boot-grid" aria-hidden="true" />
      <div className="boot-corner boot-corner-tl" aria-hidden="true" />
      <div className="boot-corner boot-corner-br" aria-hidden="true" />

      <div className="boot-center">
        <div className="boot-sigil">
          <span className="boot-sigil-ring boot-sigil-ring-outer" />
          <span className="boot-sigil-ring boot-sigil-ring-inner" />
          <span className="boot-sigil-core" />
          <span className="boot-sigil-tick boot-sigil-tick-a" />
          <span className="boot-sigil-tick boot-sigil-tick-b" />
          <span className="boot-sigil-tick boot-sigil-tick-c" />
          <span className="boot-sigil-tick boot-sigil-tick-d" />
        </div>

        <span className="boot-kicker">INTERASTRAL TRANSMISSION / ARCHIVE 01</span>
        <h1>黑塔空间站</h1>
        <p className="boot-en">HERTA SPACE STATION</p>
        <div className="boot-line" />
        <p className="boot-status">
          <span>正在接入结构数据库</span>
          <span className="boot-percent">{String(progress).padStart(3, '0')}%</span>
        </p>
        <div className="boot-progress">
          <span style={{ width: `${progress}%` }} />
          <i />
        </div>
        <div className="boot-meta">
          <span>HSS—01 / STRUCTURAL ECHO</span>
          <span>ORBITAL LAGRANGE L1</span>
          <span>SYNC: NOMINAL</span>
        </div>
      </div>

      <div className="boot-footer">
        <span>© ASTRAL ARCHIVE DEPARTMENT</span>
        <span>DO NOT ADJUST YOUR VIEWPORT</span>
      </div>
    </div>
  )
}
