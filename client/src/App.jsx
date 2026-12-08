import { Link } from 'react-router-dom'
import './App.css'
import { Header } from './components/Header'
import { useAuth } from './contexts/AuthContext'

const features = [
  {
    number: '01',
    title: 'Know what you have',
    description: 'Keep medicine details and expiry dates organized in one private inventory.',
  },
  {
    number: '02',
    title: 'Stay ahead of expiry',
    description: 'Get a clearer view of what needs attention so useful medicines are not forgotten.',
  },
  {
    number: '03',
    title: 'Share with care',
    description: 'Discover donation opportunities and follow a more transparent handover process.',
  },
]

function App() {
  const { user } = useAuth()

  return (
    <div className="home-page">
      <Header />

      <main>
        <section className="home-hero">
          <div className="home-hero-copy">
            <p className="home-eyebrow"><span aria-hidden="true" /> LESS WASTE. MORE CARE.</p>
            <h1>Good medicine deserves <span>a second chance.</span></h1>
            <p className="home-hero-description">
              Keep track of your medicine, stay ahead of expiry dates, and help eligible
              unused medicines reach people who need them.
            </p>
            <div className="home-hero-actions">
              {user ? (
                <Link to="/dashboard" className="home-button home-button-primary">
                  Go to your dashboard <span aria-hidden="true">→</span>
                </Link>
              ) : (
                <>
                  <Link to="/register" className="home-button home-button-primary">
                    Get started <span aria-hidden="true">→</span>
                  </Link>
                  <Link to="/login" className="home-button home-button-secondary">I already have an account</Link>
                </>
              )}
            </div>
            <p className="home-hero-note">A more thoughtful way to manage medicine at home.</p>
          </div>

          <div className="home-visual" aria-label="Illustration of the MediCycle medicine care process">
            <div className="home-visual-orbit home-visual-orbit-outer" />
            <div className="home-visual-orbit home-visual-orbit-inner" />
            <div className="home-visual-spark home-visual-spark-one" />
            <div className="home-visual-spark home-visual-spark-two" />
            <div className="home-pill home-pill-one"><span /></div>
            <div className="home-pill home-pill-two"><span /></div>
            <div className="home-pill home-pill-three"><span /></div>
            <div className="home-cycle-card">
              <div className="home-cycle-card-top">
                <span className="home-cycle-icon" aria-hidden="true">✳</span>
                <span>MEDICYCLE CARE CYCLE</span>
              </div>
              <div className="home-cycle-line">
                <span className="home-cycle-step-icon" aria-hidden="true">＋</span>
                <span><strong>Keep it organized</strong><small>Know what you have</small></span>
              </div>
              <div className="home-cycle-connector" />
              <div className="home-cycle-line">
                <span className="home-cycle-step-icon home-cycle-step-alert" aria-hidden="true">◷</span>
                <span><strong>Check before it expires</strong><small>Make timely decisions</small></span>
              </div>
              <div className="home-cycle-connector" />
              <div className="home-cycle-line">
                <span className="home-cycle-step-icon home-cycle-step-share" aria-hidden="true">↗</span>
                <span><strong>Pass care forward</strong><small>Share safely when eligible</small></span>
              </div>
            </div>
            <div className="home-visual-caption"><span aria-hidden="true">♥</span> Better care, less waste</div>
          </div>
        </section>

        <section className="home-benefits" aria-label="MediCycle principles">
          <div><span className="home-benefit-check" aria-hidden="true">✓</span> Your inventory, organized</div>
          <div><span className="home-benefit-check" aria-hidden="true">✓</span> Expiry awareness</div>
          <div><span className="home-benefit-check" aria-hidden="true">✓</span> Safety-first sharing</div>
        </section>

        <section className="home-features" id="why-medicycle">
          <div className="home-section-heading">
            <p className="home-eyebrow">A LITTLE CARE GOES A LONG WAY</p>
            <h2>Make better use of the medicine you already have.</h2>
            <p>Simple tools to help households and communities manage medicine more thoughtfully.</p>
          </div>
          <div className="home-feature-grid">
            {features.map((feature) => (
              <article className="home-feature-card" key={feature.number}>
                <span className="home-feature-number">{feature.number}</span>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="home-how" id="how-it-works">
          <div className="home-how-heading">
            <p className="home-eyebrow">THOUGHTFUL FROM THE START</p>
            <h2>Three steps toward less waste.</h2>
          </div>
          <div className="home-how-grid">
            <article>
              <span>01</span>
              <h3>Build your inventory</h3>
              <p>Add medicines and keep important details in one place.</p>
            </article>
            <article>
              <span>02</span>
              <h3>Review what needs attention</h3>
              <p>Use expiry views and reminders to make informed next steps.</p>
            </article>
            <article>
              <span>03</span>
              <h3>Help care travel further</h3>
              <p>Explore donation and handover tools for medicines that meet eligibility rules.</p>
            </article>
          </div>
        </section>

        <section className="home-safety" id="safety">
          <span className="home-safety-icon" aria-hidden="true">!</span>
          <div>
            <p className="home-eyebrow">SAFETY COMES FIRST</p>
            <h2>Medicine sharing should always be responsible.</h2>
            <p>
              MediCycle supports organization and connection, not medical advice.
              Never use or share expired or compromised medicine. Donation eligibility
              depends on local rules and the platform&apos;s safety checks.
            </p>
          </div>
        </section>

        <section className="home-final-cta">
          <p className="home-eyebrow">START WITH WHAT YOU HAVE</p>
          <h2>Make every medicine count.</h2>
          <p>Take a small step toward a more organized, less wasteful medicine routine.</p>
          {user ? (
            <Link to="/dashboard" className="home-button home-button-primary">
              Open your dashboard <span aria-hidden="true">→</span>
            </Link>
          ) : (
            <Link to="/register" className="home-button home-button-primary">
              Create your free account <span aria-hidden="true">→</span>
            </Link>
          )}
        </section>
      </main>

      <footer className="home-footer">
        <Link to="/" className="home-brand" aria-label="MediCycle home">
          <span className="home-brand-mark" aria-hidden="true">M</span>
          <span>MediCycle<span className="home-brand-accent">.</span></span>
        </Link>
        <p>Better care, less waste.</p>
        <div>
          {user ? (
            <>
              <Link to="/dashboard">Dashboard</Link>
              <Link to="/profile">Profile</Link>
            </>
          ) : (
            <>
              <Link to="/login">Log in</Link>
              <Link to="/register">Create account</Link>
            </>
          )}
          <span>© {new Date().getFullYear()} MediCycle</span>
        </div>
      </footer>
    </div>
  )
}

export default App
