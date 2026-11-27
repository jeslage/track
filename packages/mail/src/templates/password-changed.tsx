import { Button, Link, Section, Text } from "@react-email/components";
import { button, MailLayout, small, text } from "../components/layout";

export type PasswordChangedMailProps = {
  name: string;
  /** When it happened, in words (with the time zone). */
  changedAt: string;
  /** Where to reset the password if this wasn't them. */
  resetLink: string;
};

export const passwordChangedSubject = "Your track password was changed";

export default function PasswordChangedMail({ name, changedAt, resetLink }: PasswordChangedMailProps) {
  return (
    <MailLayout
      preview="Your track password was changed"
      footer="You get this mail whenever the password of your track account is changed, so a change you didn't make doesn't go unnoticed."
    >
      <Text style={text}>Hi {name},</Text>
      <Text style={text}>The password of your track account was changed on {changedAt}.</Text>
      <Text style={text}>If that was you, there is nothing to do.</Text>
      <Text style={text}>
        If it wasn't you, someone else may have access to your account. Reset your password now, and ask whoever runs
        your server to look at the devices logged in to your account.
      </Text>
      <Section style={{ margin: "24px 0" }}>
        <Button href={resetLink} style={button}>
          Reset my password
        </Button>
      </Section>
      <Text style={small}>If the button doesn't work, open this address:</Text>
      <Text style={{ ...small, margin: "4px 0 0", wordBreak: "break-all" }}>
        <Link href={resetLink} style={{ color: "inherit" }}>
          {resetLink}
        </Link>
      </Text>
    </MailLayout>
  );
}

PasswordChangedMail.PreviewProps = {
  name: "Johannes",
  changedAt: "27 November 2026, 15:42 CET",
  resetLink: "https://track.example.com/forgot-password",
} satisfies PasswordChangedMailProps;
