import Link from "next/link";

export default function Header() {
  return (
    <header className="d-flex justify-content-between align-items-center px-4 py-2 border-bottom bg-white" style={{color:"#252c28",minHeight:56}}>
      <Link href="/" className="d-flex align-items-center gap-2 text-decoration-none fw-bold fs-5" style={{color:"#252c28"}}>
        <span className="d-inline-flex align-items-center justify-content-center rounded-3" style={{width:32,height:32,background:"#176b54",color:"white"}}><i className="bi bi-arrow-up-right"/></span>ReachBoost
      </Link>
      <nav className="d-flex gap-4 small"><Link href="/" className="text-decoration-none text-secondary">Home</Link><Link href="/dashboard" className="text-decoration-none fw-semibold" style={{color:"#176b54"}}>Dashboard</Link></nav>
    </header>
  );
}
