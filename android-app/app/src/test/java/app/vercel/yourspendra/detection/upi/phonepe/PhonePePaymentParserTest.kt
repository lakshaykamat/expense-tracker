package app.vercel.yourspendra.detection.upi.phonepe

import app.vercel.yourspendra.detection.upi.PaymentParseReason
import app.vercel.yourspendra.detection.upi.PaymentScreenNode
import app.vercel.yourspendra.detection.upi.PaymentScreenObservationGate
import app.vercel.yourspendra.detection.upi.ProviderParseResult
import app.vercel.yourspendra.detection.upi.fingerprint
import app.vercel.yourspendra.detection.upi.referenceFingerprint
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PhonePePaymentParserTest {
    private val parser = PhonePePaymentParser()

    @Test fun parsesOnlyExplicitOutgoingSuccessWithCompleteFields() {
        val result = parser.parse(successScreen()) as ProviderParseResult.Detected
        assertEquals(125_050L, result.payment.amountPaise)
        assertEquals("Riya Sharma", result.payment.payee)
        assertEquals("2026-12-21T20:10", result.payment.transactionDateTime.toString())
        assertEquals("123456789012", result.payment.providerReference)
        assertTrue(result.payment.directionEvidence.contains("paid to", ignoreCase = true))
    }

    @Test fun parsesPhonePeDateWithTheWordAt() {
        val screen = successScreen().copy(children = successScreen().children.map { node ->
            if (node.text == "21 Dec 2026, 8:10 PM") node.copy(text = "24 December 2026 at 11:16 PM") else node
        })
        val result = parser.parse(screen) as ProviderParseResult.Detected
        assertEquals("2026-12-24T23:16", result.payment.transactionDateTime.toString())
    }

    @Test fun parsesConfirmationCardWithSplitExpenseAndAdjacentUpiPayee() {
        val screen = PaymentScreenNode(children = listOf(
            PaymentScreenNode(text = "Payment Successful"),
            PaymentScreenNode(text = "24 December 2026 at 11:16 PM"),
            PaymentScreenNode(children = listOf(
                PaymentScreenNode(text = "Asha Rao"),
                PaymentScreenNode(text = "••••••1234@bank"),
                PaymentScreenNode(text = "₹1"),
                PaymentScreenNode(text = "Split Expense"),
            )),
        ))
        val result = parser.parse(screen) as ProviderParseResult.Detected
        assertEquals(100L, result.payment.amountPaise)
        assertEquals("Asha Rao", result.payment.payee)
        assertEquals("2026-12-24T23:16", result.payment.transactionDateTime.toString())
        assertEquals("Split Expense", result.payment.directionEvidence)
    }

    @Test fun failureAndPendingScreensAreNotPayments() {
        assertEquals(ProviderParseResult.NotPayment, parser.parse(PaymentScreenNode(text = "Payment Failed")))
        assertEquals(ProviderParseResult.NotPayment, parser.parse(PaymentScreenNode(text = "Payment Pending")))
    }

    @Test fun successfulScreenWithoutPositiveOutgoingEvidenceIsSkipped() {
        val screen = successScreen().copy(children = successScreen().children.filterNot { it.text == "You paid to Riya Sharma" })
        assertEquals(ProviderParseResult.NotOutgoing, parser.parse(screen))
    }

    @Test fun incomingSuccessIsNotTreatedAsOutgoing() {
        val incoming = PaymentScreenNode(children = listOf(
            PaymentScreenNode(text = "Payment Successful"),
            PaymentScreenNode(text = "Received from Riya Sharma"),
            PaymentScreenNode(text = "₹1,250.50"),
            PaymentScreenNode(text = "21 Dec 2026, 8:10 PM"),
        ))
        assertEquals(ProviderParseResult.NotOutgoing, parser.parse(incoming))
    }

    @Test fun adAmountsAreExcludedAndMultiplePaymentAmountsAreAmbiguous() {
        val base = successScreen()
        val withAd = base.copy(children = base.children + PaymentScreenNode(
            resourceId = "com.phonepe.app:id/inmobi-ad-container",
            children = listOf(PaymentScreenNode(text = "₹99,999.00")),
        ))
        val detected = parser.parse(withAd) as ProviderParseResult.Detected
        assertEquals(125_050L, detected.payment.amountPaise)

        val multiple = base.copy(children = base.children + PaymentScreenNode(text = "INR 20.00"))
        assertEquals(
            ProviderParseResult.Ambiguous(PaymentParseReason.AMBIGUOUS_AMOUNT),
            parser.parse(multiple),
        )
        val repeated = base.copy(children = base.children + PaymentScreenNode(text = "₹1,250.50"))
        assertEquals(
            ProviderParseResult.Ambiguous(PaymentParseReason.AMBIGUOUS_AMOUNT),
            parser.parse(repeated),
        )
    }

    @Test fun missingPayeeOrDisplayedTransactionTimeDoesNotCreatePayment() {
        val base = successScreen()
        val missingPayee = base.copy(children = base.children.filterNot { it.text == "You paid to Riya Sharma" } + PaymentScreenNode(text = "You paid"))
        assertEquals(
            ProviderParseResult.Incomplete(PaymentParseReason.MISSING_PAYEE),
            parser.parse(missingPayee),
        )

        val missingDate = base.copy(children = base.children.filterNot { it.text?.contains("2026") == true })
        assertEquals(
            ProviderParseResult.Incomplete(PaymentParseReason.MISSING_DATE_TIME),
            parser.parse(missingDate),
        )

        val missingAmount = base.copy(children = base.children.filterNot { it.text == "₹1,250.50" })
        assertEquals(
            ProviderParseResult.Incomplete(PaymentParseReason.MISSING_AMOUNT),
            parser.parse(missingAmount),
        )
    }

    @Test fun fingerprintUsesReferenceWhenAvailableAndFallbackWhenNot() {
        val payment = (parser.parse(successScreen()) as ProviderParseResult.Detected).payment
        val reopened = payment.copy(directionEvidence = "Paid to Riya Sharma")
        assertEquals(payment.fingerprint(), reopened.fingerprint())
        assertNotEquals(payment.fingerprint(), payment.copy(providerReference = "123456789013").fingerprint())
        val withoutReference = payment.copy(providerReference = null)
        assertEquals(withoutReference.fingerprint(), withoutReference.copy(directionEvidence = "You paid").fingerprint())
        assertNotEquals(withoutReference.fingerprint(), withoutReference.copy(amountPaise = 125_051L).fingerprint())
        assertEquals(payment.referenceFingerprint(), reopened.referenceFingerprint())
        assertEquals(null, withoutReference.referenceFingerprint())
        assertTrue(payment.fingerprint().matches(Regex("[a-f0-9]{64}")))
    }

    @Test fun sameScreenReadsAreSuppressedButNewPaymentWithSameDetailsIsAccepted() {
        val gate = PaymentScreenObservationGate()
        assertEquals(false, gate.accept("old-success-screen"))
        assertTrue(gate.waitingForNewPayment())
        gate.observeNonPayment()
        assertTrue(gate.accept("same-payee-amount-time"))
        assertEquals(false, gate.accept("same-payee-amount-time"))
        gate.observeNonPayment()
        assertTrue(gate.accept("same-payee-amount-time"))
    }

    private fun successScreen() = PaymentScreenNode(children = listOf(
        PaymentScreenNode(text = "Payment Successful"),
        PaymentScreenNode(text = "You paid to Riya Sharma"),
        PaymentScreenNode(text = "₹1,250.50"),
        PaymentScreenNode(text = "21 Dec 2026, 8:10 PM"),
        PaymentScreenNode(text = "UPI Ref 123456789012"),
    ))
}
