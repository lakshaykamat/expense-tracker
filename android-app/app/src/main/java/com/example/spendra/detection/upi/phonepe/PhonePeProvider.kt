package com.example.spendra.detection.upi.phonepe

import com.example.spendra.detection.upi.PaymentAppProvider
import com.example.spendra.detection.upi.PaymentScreenNode
import com.example.spendra.detection.upi.ProviderParseResult
import java.util.Locale

class PhonePeProvider(
    private val parser: PhonePePaymentParser = PhonePePaymentParser(),
) : PaymentAppProvider {
    override val id: String = ID
    override val packageName: String = PACKAGE_NAME
    override fun shouldSkipNode(resourceId: String?): Boolean = shouldSkipResource(resourceId)
    override fun parseOutgoingPayment(root: PaymentScreenNode): ProviderParseResult = parser.parse(root)

    companion object {
        const val ID = "phonepe"
        const val PACKAGE_NAME = "com.phonepe.app"

        private val ignoredResourceParts = listOf(
            "inmobi-ad",
            "inmobi-ad-container",
            "inmobi_adchoicecontainer",
            "liftoff-",
        )

        fun shouldSkipResource(resourceId: String?): Boolean =
            resourceId?.lowercase(Locale.ROOT)?.let { value -> ignoredResourceParts.any(value::contains) } == true
    }
}
