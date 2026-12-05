#import <RCTAppDelegate.h>
#import <UIKit/UIKit.h>
#import <Expo/Expo.h>

// UIWindowSceneDelegate so the app delegate can serve as its own scene
// delegate — see the scene: callback in the .mm. Declaring it here avoids a
// separate SceneDelegate class, which would mean editing project.pbxproj by
// hand to add the file to the target.
@interface AppDelegate : EXAppDelegateWrapper <UIWindowSceneDelegate>

@end
