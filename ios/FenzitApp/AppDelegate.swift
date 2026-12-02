import UIKit
import FirebaseCore
import GoogleMaps

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // Google Maps SDK key — react-native-maps requires this to be the FIRST
    // call of this method. Read from Info.plist (GOOGLE_MAPS_API_KEY) so the
    // key is still in the tracked Info.plist for now; restrict it by iOS
    // bundle id com.fenzit before launch.
    if let mapsApiKey = Bundle.main.object(
      forInfoDictionaryKey: "GOOGLE_MAPS_API_KEY") as? String {
      GMSServices.provideAPIKey(mapsApiKey)
    }

    // Firebase (FCM, Crashlytics, Analytics) — reads GoogleService-Info.plist
    // from the app bundle. Must run before the React factory starts so every
    // RNFB native module finds the [DEFAULT] app on init. The factory starts
    // from SceneDelegate, after this method returns.
    FirebaseApp.configure()

    return true
  }
}
