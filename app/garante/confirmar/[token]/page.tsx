import ConfirmGuarantorAccess from "../page"

/**
 * Path-based form preserves the one-use authentication token across email
 * redirects and link decoration. Verification happens ONLY on explicit click
 * in the shared client component.
 */
export default function GuarantorTokenLanding() {
  return <ConfirmGuarantorAccess />
}
