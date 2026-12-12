import { Donut } from './Donut'

export function Splash() {
  return (
    <main className="splash" aria-busy="true" aria-label="Loading">
      <div className="splash-donut">
        <Donut share={0} />
      </div>
    </main>
  )
}
