import Link from "next/link";

const steps = [
  { icon: "bi-link-45deg", title: "Add your content", description: "Paste a link to an existing LinkedIn, Facebook or YouTube post." },
  { icon: "bi-people", title: "Discover audiences", description: "Find relevant discussions and communities where your content could add value." },
  { icon: "bi-graph-up-arrow", title: "Measure growth", description: "Monitor available engagement metrics and refine your promotion strategy." },
];

export default function Home() {
  return (
    <>
      <section className="py-5 text-center" style={{ background: "linear-gradient(135deg, #eef4ff, #f8fafc)" }}>
        <div className="container py-5">
          <span className="text-primary fw-semibold small text-uppercase">Organic social media growth</span>
          <h1 className="display-4 fw-bold mx-auto mt-3 mb-3" style={{ maxWidth: 800 }}>
            Great content deserves a bigger audience.
          </h1>
          <p className="lead text-secondary mx-auto mb-4" style={{ maxWidth: 690 }}>
            Discover relevant audiences, promote your existing content and measure real engagement across social platforms.
          </p>
          <Link href="/dashboard" className="btn btn-primary btn-lg px-4">
            Boost My Content <i className="bi bi-arrow-right ms-2" aria-hidden="true" />
          </Link>
          <div className="d-flex flex-wrap justify-content-center gap-4 mt-5 fw-semibold">
            <span style={{ color: "#0a66c2" }}><i className="bi bi-linkedin me-2" aria-hidden="true" />LinkedIn</span>
            <span style={{ color: "#0866ff" }}><i className="bi bi-facebook me-2" aria-hidden="true" />Facebook</span>
            <span style={{ color: "#cc0000" }}><i className="bi bi-youtube me-2" aria-hidden="true" />YouTube</span>
          </div>
        </div>
      </section>
      <section className="container py-5">
        <div className="text-center mb-4">
          <h2 className="fw-bold">How ReachBoost works</h2>
          <p className="text-secondary">Three simple steps to smarter content promotion.</p>
        </div>
        <div className="row g-4">
          {steps.map((step, index) => (
            <div className="col-md-4" key={step.title}>
              <div className="card border-0 shadow-sm h-100">
                <div className="card-body p-4">
                  <div className="d-flex align-items-center justify-content-between mb-3">
                    <i className={step.icon + " fs-2 text-primary"} aria-hidden="true" />
                    <span className="text-secondary small">0{index + 1}</span>
                  </div>
                  <h3 className="h5 fw-bold">{step.title}</h3>
                  <p className="text-secondary mb-0">{step.description}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
        <div className="text-center mt-5 pt-4 border-top">
          <h2 className="h4 fw-bold">Built for authentic growth</h2>
          <div className="d-flex flex-wrap justify-content-center gap-4 my-3">
            {["No bots", "No fake engagement", "Relevant audience discovery"].map(item => (
              <span key={item}><i className="bi bi-check-circle-fill text-success me-2" aria-hidden="true" />{item}</span>
            ))}
          </div>
          <p className="small text-secondary mb-0">ReachBoost helps you discover promotion opportunities. Results depend on your content and audience; engagement is not guaranteed.</p>
        </div>
      </section>
    </>
  );
}
