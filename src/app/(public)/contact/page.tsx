import { Metadata } from "next";
import { QuoteForm } from "@/components/quote/quote-form";

export const metadata: Metadata = {
  title: "Ask About Your Boring Project, Traverse City MI",
  description:
    "Thinking about directional boring in Northern Michigan? Tell us a little about your project and we'll call you to talk it through. No obligation. Call (231) 264-0757.",
};

export default function ContactPage() {
  return (
    <div className="py-16 sm:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight">
            Ask About <span className="text-primary">Your Project</span>
          </h1>
          <p className="mt-4 text-lg text-muted-foreground max-w-2xl mx-auto">
            No quote forms and no pressure. Tell us a little about what you need,
            and someone from our office will call you to talk it through. Boring
            often costs less than people expect, and it leaves your driveway,
            lawn, and trees alone.
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            Prefer to talk it through?{" "}
            <a href="tel:+12312640757" className="text-primary font-semibold hover:underline">
              Call (231) 264-0757
            </a>
          </p>
        </div>

        <QuoteForm />
      </div>
    </div>
  );
}
