import {ConcentricCircleMark} from '@/components/marketing/concentric-circle-mark';

/**
 * One verified question and answer, already in the server HTML.
 * HOLD placeholders are not rendered through this component.
 * `decorativeMark` is the homepage identity band only. Other answers stay text.
 */
type CoreAnswerProps = Readonly<{
  id: string;
  question: string;
  answer: string;
  decorativeMark?: boolean;
}>;

export function CoreAnswer({id, question, answer, decorativeMark = false}: CoreAnswerProps) {
  const copy = (
    <>
      <h2 className="text-2xl font-semibold" id={id}>{question}</h2>
      <p className="mt-4 max-w-3xl text-lg leading-relaxed">{answer}</p>
    </>
  );

  if (!decorativeMark) {
    return (
      <section className="section" aria-labelledby={id}>
        <div className="shell">{copy}</div>
      </section>
    );
  }

  return (
    <section className="section home-identity" aria-labelledby={id}>
      <div className="shell home-identity-band">
        <div className="home-identity-copy">{copy}</div>
        <span className="home-identity-mark" aria-hidden="true">
          <ConcentricCircleMark />
        </span>
      </div>
    </section>
  );
}
