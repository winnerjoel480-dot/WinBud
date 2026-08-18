import AuthForm from "@/components/auth-form";
export const metadata = { title: "Create account · WinBud" };
export default function SignupPage() {
  return <AuthForm mode="signup" />;
}
