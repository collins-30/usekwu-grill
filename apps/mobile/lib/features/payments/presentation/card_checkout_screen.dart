import 'package:material_ui/material_ui.dart';
import 'package:webview_flutter/webview_flutter.dart';

/// The path Monnify sends the browser to after the card page (set by the API).
const monnifyReturnPath = '/payments/monnify/return';

bool isMonnifyReturn(String url) =>
    Uri.tryParse(url)?.path == monnifyReturnPath;

/// How the card page was left.
enum CheckoutExit {
  /// Monnify sent the customer back: the payment may have gone through.
  returned,

  /// The customer closed the page themselves.
  closed,
}

/// Monnify's hosted card page inside the app. It never decides whether the
/// payment worked: when Monnify sends the customer back, the page closes and the
/// app asks the server.
class CardCheckoutScreen extends StatefulWidget {
  const CardCheckoutScreen({super.key, required this.checkoutUri});

  final Uri checkoutUri;

  @override
  State<CardCheckoutScreen> createState() => _CardCheckoutScreenState();
}

class _CardCheckoutScreenState extends State<CardCheckoutScreen> {
  late final WebViewController _controller;
  int _progress = 0;
  bool _done = false;

  void _finish(CheckoutExit exit) {
    if (_done || !mounted) return;
    _done = true;
    Navigator.of(context).pop(exit);
  }

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(
        NavigationDelegate(
          onNavigationRequest: (request) {
            if (isMonnifyReturn(request.url)) {
              _finish(CheckoutExit.returned);
              return NavigationDecision.prevent;
            }
            return NavigationDecision.navigate;
          },
          // Some redirects don't ask first; catch them as soon as they start.
          onPageStarted: (url) {
            if (isMonnifyReturn(url)) _finish(CheckoutExit.returned);
          },
          onUrlChange: (change) {
            final url = change.url;
            if (url != null && isMonnifyReturn(url)) {
              _finish(CheckoutExit.returned);
            }
          },
          onProgress: (progress) {
            if (mounted) setState(() => _progress = progress);
          },
        ),
      )
      ..loadRequest(widget.checkoutUri);
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _finish(CheckoutExit.closed);
      },
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Pay with card'),
          leading: IconButton(
            icon: const Icon(Icons.close),
            tooltip: 'Close',
            onPressed: () => _finish(CheckoutExit.closed),
          ),
          bottom: _progress < 100
              ? PreferredSize(
                  preferredSize: const Size.fromHeight(3),
                  child: LinearProgressIndicator(value: _progress / 100),
                )
              : null,
        ),
        body: WebViewWidget(controller: _controller),
      ),
    );
  }
}
