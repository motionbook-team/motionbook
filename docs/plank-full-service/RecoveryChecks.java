import org.junit.platform.engine.discovery.DiscoverySelectors;
import org.junit.platform.launcher.core.LauncherDiscoveryRequestBuilder;
import org.junit.platform.launcher.core.LauncherFactory;
import org.junit.platform.launcher.listeners.SummaryGeneratingListener;

public class RecoveryChecks {
    public static void main(String[] args) {
        var request = LauncherDiscoveryRequestBuilder.request()
            .selectors(DiscoverySelectors.selectClass("com.motionbook.PrecisionWorkflowPlankRecoveryTest"),
                DiscoverySelectors.selectClass("com.motionbook.PrecisionWorkflowPlankReconciliationTest"))
            .build();
        var listener = new SummaryGeneratingListener();
        LauncherFactory.create().execute(request, listener);
        var summary = listener.getSummary();
        var output = new java.io.PrintWriter(System.out, true);
        summary.printTo(output);
        summary.printFailuresTo(output);
        if (summary.getTestsFailedCount() != 0 || summary.getTestsFoundCount() != 3) {
            System.exit(1);
        }
    }
}
