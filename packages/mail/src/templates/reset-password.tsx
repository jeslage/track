import { Button, Link, Section, Text } from "@react-email/components";
import { button, MailLayout, small, text } from "../components/layout";

export type ResetPasswordMailProps = {
  name: string;
  /** The link that opens the reset page (it carries the one-time token). */
  link: string;
  /** How long it works, in words, e.g. "1 hour". */
  validFor: string;
};

export const resetPasswordSubject = "Reset your track password";

export default function ResetPasswordMail({ name, link, validFor }: ResetPasswordMailProps) {
  return (
    <MailLayout
      preview="Choose a new password for track"
      footer="If you didn't ask for this, ignore this mail: your password stays as it is and the link stops working by itself."
    >
      <Text style={text}>Hi {name},</Text>
      <Text style={text}>
        Someone asked to reset the password of your track account. Use the button to choose a new one.
      </Text>
      <Section style={{ margin: "24px 0" }}>
        <Button href={link} style={button}>
          Choose a new password
        </Button>
      </Section>
      <Text style={small}>
        The link works once and for {validFor}. Resetting logs you out everywhere, including your terminal. If the
        button doesn't work, open this address:
      </Text>
      <Text style={{ ...small, margin: "4px 0 0", wordBreak: "break-all" }}>
        <Link href={link} style={{ color: "inherit" }}>
          {link}
        </Link>
      </Text>
    </MailLayout>
  );
}

ResetPasswordMail.PreviewProps = {
  name: "Johannes",
  link: "https://track.example.com/api/auth/reset-password/abc123?callbackURL=https%3A%2F%2Ftrack.example.com%2Freset-password",
  validFor: "1 hour",
} satisfies ResetPasswordMailProps;
