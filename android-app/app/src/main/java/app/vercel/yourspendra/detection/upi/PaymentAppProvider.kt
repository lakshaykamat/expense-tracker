package app.vercel.yourspendra.detection.upi

import app.vercel.yourspendra.detection.upi.phonepe.PhonePeProvider

interface PaymentAppProvider {
    val id: String
    val packageName: String
    fun shouldSkipNode(resourceId: String?): Boolean = false
    fun parseOutgoingPayment(root: PaymentScreenNode): ProviderParseResult
}

object PaymentProviderRegistry {
    val providers: List<PaymentAppProvider> = listOf(PhonePeProvider())
    fun forPackage(packageName: String): PaymentAppProvider? = providers.firstOrNull { it.packageName == packageName }
}
