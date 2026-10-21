import LoginForm from "./login-form";

// The Worker secret is present while the page renders on the server. The browser
// bundle has no Worker env, so the client must receive the list as a prop.
export default function LoginPage() {
  return <LoginForm providers={process.env.NEXT_PUBLIC_AUTH_PROVIDERS ?? ""} />;
}
