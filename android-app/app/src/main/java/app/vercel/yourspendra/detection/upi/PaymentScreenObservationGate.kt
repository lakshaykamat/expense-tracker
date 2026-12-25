package app.vercel.yourspendra.detection.upi

/** Requires a non-success screen before accepting a success screen as a new payment. */
class PaymentScreenObservationGate {
    private var currentFingerprint: String? = null
    private var readyForPayment = false

    fun accept(fingerprint: String): Boolean {
        if (!readyForPayment || currentFingerprint == fingerprint) return false
        currentFingerprint = fingerprint
        readyForPayment = false
        return true
    }

    fun reset() {
        currentFingerprint = null
        readyForPayment = false
    }

    fun observeNonPayment() {
        currentFingerprint = null
        readyForPayment = true
    }

    fun resetIfCurrent(fingerprint: String) {
        if (currentFingerprint == fingerprint) observeNonPayment()
    }

    fun waitingForNewPayment(): Boolean = !readyForPayment && currentFingerprint == null
}
