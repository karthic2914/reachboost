import Link from "next/link";
export default function Home() {
  return (
       <div className="container text-center py-5">
      <h1>Welcome to ReachBoost</h1>

      <p>Grow your social media reach organically.</p>

      <Link href="/dashboard" className="btn btn-primary">
        Get Started
      </Link>
    </div>
  );

}