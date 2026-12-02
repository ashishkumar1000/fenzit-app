import UIKit
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider
import RNBootSplash

// iOS 27 SDK (Xcode 27) requires the UIScene life cycle: an app built with it
// is terminated at launch unless Info.plist declares UIApplicationSceneManifest
// and a scene delegate owns the window. The window and the React Native entry
// point therefore live here, not in AppDelegate. Single scene only
// (UIApplicationSupportsMultipleScenes = false), which is what RN 0.88 supports.
//
// Shape follows react-native-community/template 0.88-stable, template/ios/
// HelloWorld/SceneDelegate.swift.
class SceneDelegate: RCTDefaultReactNativeFactoryDelegate, UIWindowSceneDelegate {
  var window: UIWindow?
  var reactNativeFactory: RCTReactNativeFactory?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene else {
      return
    }

    dependencyProvider = RCTAppDependencyProvider()
    reactNativeFactory = RCTReactNativeFactory(delegate: self)
    window = UIWindow(windowScene: windowScene)

    // Mirror the window into the app delegate for libraries that still read
    // UIApplication.shared.delegate.window (see the property comment in
    // AppDelegate). The scene still owns the window; this is only a reference.
    (UIApplication.shared.delegate as? AppDelegate)?.window = window

    reactNativeFactory?.startReactNative(
      withModuleName: "FenzitApp",
      in: window,
      connectionOptions: connectionOptions
    )
  }

  // BootSplash's documented hook for RN >= 0.88. The ObjC selector is
  // customizeRootView:, declared on RCTUIConfiguratorProtocol (inherited by
  // RCTReactNativeFactoryDelegate); Swift strips the type name, so the
  // override is customize(_:). RN calls this with the real React root view
  // before mounting, which is exactly what the splash needs: under the New
  // Architecture initWithStoryboard casts it to RCTSurfaceHostingProxyRootView
  // and calls setLoadingView: on it.
  override func customize(_ rootView: RCTRootView) {
    super.customize(rootView)
    RNBootSplash.initWithStoryboard("BootSplash", rootView: rootView)
  }

  // Links and user activities now arrive at the scene, not the app delegate.
  // Forward them to RCTLinkingManager so React Native's Linking API keeps
  // working. The app opens tel:/mailto: links today, and push taps arrive
  // through RNFB's notification delegate, unaffected by the scene switch.
  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    RCTLinkingManager.scene(scene, openURLContexts: URLContexts)
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    RCTLinkingManager.scene(scene, continue: userActivity)
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
