plugins {java}
dependencies {
    implementation(project(":common"))
    compileOnly(fileTree(providers.gradleProperty("paperLibs").get()){ include("*.jar") })
}
tasks.jar {
    archiveBaseName.set("ArcadiaGuard-Paper")
    from(project(":common").extensions.getByType<SourceSetContainer>()["main"].output)
}
